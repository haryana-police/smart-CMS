// src/services/universalEvidenceService.ts
// Universal Service for Persistent Processed Evidence & Reusable Case Data
// Works across Complaints, FIR, Roznamcha GD, and Enquiry Workspace.
// Stores both raw evidence and structured processed data in persistent backend database.
// Guarantees "Process Once and Reuse Everywhere" across all document generation modules.

import {
  UniversalEvidenceRecord,
  EvidenceModuleType,
  ProcessedEvidenceStructuredData,
} from "@/types/evidence";

const LOCAL_STORAGE_KEY = "cms_universal_processed_evidence_records_v1";

let memoryCache: UniversalEvidenceRecord[] | null = null;
let isInitialSyncDone = false;
let cacheOwner='';
function evidenceCacheKey(){const owner=typeof window !== 'undefined'?(localStorage.getItem('haryana_police_cms_user') || ''):'';if(owner!==cacheOwner){memoryCache=null;isInitialSyncDone=false;cacheOwner=owner;}return `${LOCAL_STORAGE_KEY}:${owner}`;}
async function checkedEvidenceRequest(url:string,options:RequestInit){const res=await fetch(url,options);if(!res.ok){const body=await res.json().catch(()=>({}));throw new Error(body.error || `Evidence operation failed (${res.status}).`);}return res;}


function loadLocalCache(): UniversalEvidenceRecord[] {
  if (typeof window === "undefined") return [];
  const cacheKey=evidenceCacheKey();
  if (memoryCache !== null) return memoryCache;
  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      memoryCache = JSON.parse(raw);
      return memoryCache || [];
    }
  } catch (e) {
    console.warn("Could not load evidence from localStorage:", e);
  }
  memoryCache = [];
  return memoryCache;
}

function persistLocalCache(records: UniversalEvidenceRecord[]): void {
  memoryCache = records;
  if (typeof window === "undefined") return;
  try {
    // Strip very large data URLs if needed for localStorage quota safety
    const safeForLocal = records.map((r) => {
      if (r.rawDocument?.dataUrl && r.rawDocument.dataUrl.length > 500000) {
        return {
          ...r,
          rawDocument: {
            ...r.rawDocument,
            dataUrl: "", // truncate in localStorage, full remains on server
          },
        };
      }
      return r;
    });
    localStorage.setItem(evidenceCacheKey(), JSON.stringify(safeForLocal));
    window.dispatchEvent(new CustomEvent("cms-evidence-updated"));
  } catch (err) {
    console.warn("LocalStorage quota alert in universalEvidenceService:", err);
  }
}

export const universalEvidenceService = {
  /**
   * Initializes / syncs in-memory and local cache with the persistent server database
   */
  async syncFromServer(caseId?: string, caseNumber?: string): Promise<UniversalEvidenceRecord[]> {
    if (typeof window === "undefined") return [];
    try {
      const url = new URL("/api/evidence/store", window.location.origin);
      if (caseId) url.searchParams.set("caseId", caseId);
      if (caseNumber) url.searchParams.set("caseNumber", caseNumber);

      const res = await fetch(url.toString(), { method: "GET" });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.records)) {
          const current = loadLocalCache();
          const serverRecords: UniversalEvidenceRecord[] = data.records;

          const merged=caseId || caseNumber ? [...current.filter(r=>r.caseId!==caseId && (!caseNumber || r.caseNumber!==caseNumber)),...serverRecords] : serverRecords;
          persistLocalCache(merged);
          isInitialSyncDone = true;
          return merged;
        }
      }
    } catch (err) {
      console.warn("Could not sync evidence from server:", err);
    }
    return loadLocalCache();
  },

  /**
   * Retrieves all evidence records currently cached
   */
  getAll(): UniversalEvidenceRecord[] {
    const list = loadLocalCache();
    if (!isInitialSyncDone && typeof window !== "undefined") {
      this.syncFromServer();
    }
    return list;
  },

  /**
   * Retrieves all processed evidence records bound to a specific case (Complaint ID / FIR No / GD No)
   */
  getByCase(caseIdOrNumber: string): UniversalEvidenceRecord[] {
    if (!caseIdOrNumber) return [];
    const target = caseIdOrNumber.toLowerCase().trim();
    const records = this.getAll();
    return records.filter(
      (r) =>
        (r.caseId && r.caseId.toLowerCase().trim() === target) ||
        (r.caseNumber && r.caseNumber.toLowerCase().trim() === target)
    );
  },

  /**
   * Retrieves all processed evidence records bound to a specific case number
   */
  getByCaseNumber(caseNumber: string): UniversalEvidenceRecord[] {
    return this.getByCase(caseNumber);
  },

  /**
   * Retrieves a single record by file ID (matches attachment.id, doc.id)
   */
  getByFileId(fileId: string): UniversalEvidenceRecord | null {
    if (!fileId) return null;
    const cleanId = fileId.replace(/^(?:att_|doc_|doc_att_)/, "").toLowerCase().trim();
    const records = this.getAll();
    return (
      records.find(
        (r) =>
          r.fileId.toLowerCase().trim() === fileId.toLowerCase().trim() ||
          r.id.toLowerCase().trim() === fileId.toLowerCase().trim()
      ) || null
    );
  },

  /**
   * Retrieves record by file name and case ID
   */
  getByFileName(fileName: string, caseIdOrNumber?: string): UniversalEvidenceRecord | null {
    if (!fileName) return null;
    const cleanName = fileName.toLowerCase().trim();
    const records = this.getAll();
    const matches = records.filter((r) => {
        const matchesName =
          (r.rawDocument?.fileName || "").toLowerCase().trim() === cleanName ||
          (r.structuredData?.classifiedDocumentName || "").toLowerCase().trim() === cleanName;
        if (!matchesName) return false;
        if (!caseIdOrNumber) return true;
        const target = caseIdOrNumber.toLowerCase().trim();
        return (
          (r.caseId && r.caseId.toLowerCase().trim() === target) ||
          (r.caseNumber && r.caseNumber.toLowerCase().trim() === target)
        );
      });
    return matches.length===1?matches[0]:null;
  },

  /**
   * Universal registration & processing entry point.
   * Guarantees "Process Once and Reuse Everywhere":
   * 1. Checks if file has already been processed with status COMPLETED.
   * 2. If yes: immediately reuses stored data without reprocessing (0ms, 0 cost).
   * 3. If no: executes server processing pipeline and permanently saves to database.
   */
  async registerAndProcess(params: {
    file?: File;
    dataUrl?: string;
    text?: string;
    fileName?: string;
    fileId?: string;
    caseId?: string;
    caseNumber?: string;
    module?: EvidenceModuleType;
    uploadedBy?: string;
    forceReprocess?: boolean;
  }): Promise<UniversalEvidenceRecord> {
    const fileId = params.fileId || `ev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const fileName = params.file ? params.file.name : params.fileName || "case_document.pdf";

    // Only the server's content checksum can establish that an upload is unchanged.
    // A repeated filename/file ID may contain new facts and must reach processing.

    // Call server processing pipeline
    try {
      const formData = new FormData();
      if (params.file) formData.append("file", params.file);
      if (params.dataUrl) formData.append("dataUrl", params.dataUrl);
      if (params.text) formData.append("text", params.text);
      formData.append("fileName", fileName);
      formData.append("fileId", fileId);
      if (params.caseId) formData.append("caseId", params.caseId);
      if (params.caseNumber) formData.append("caseNumber", params.caseNumber);
      if (params.module) formData.append("module", params.module);
      if (params.uploadedBy) formData.append("uploadedBy", params.uploadedBy);
      if (params.forceReprocess) formData.append("forceReprocess", "true");

      const res = await fetch("/api/evidence/process", {
        method: "POST",
        body: formData,
      });

      const resJson = await res.json();
      if (resJson.success && resJson.record) {
        const record: UniversalEvidenceRecord = resJson.record;

        // Update local cache
        const current = loadLocalCache();
        const idx = current.findIndex((r) => r.id === record.id || r.fileId === record.fileId);
        if (idx !== -1) {
          current[idx] = record;
        } else {
          current.unshift(record);
        }
        // Immediately feed newly harvested vocabulary from this file into the portal-wide AutoSuggest dictionary!
        persistLocalCache(current);
        if (resJson.harvestedVocabulary && typeof window !== "undefined") {
          try {
            const { words = [], phrases = [] } = resJson.harvestedVocabulary;
            const { suggestionStore } = await import("@/lib/suggestionStore");
            suggestionStore.importHarvestedVocabulary(words, phrases);
            window.dispatchEvent(new CustomEvent("cms-evidence-harvested", { detail: { words, phrases } }));
          } catch (e) {
            console.warn("Could not auto-import harvested vocabulary:", e);
          }
        }

        return record;
      } else if (resJson.record) {
        // Returned failed record
        const record: UniversalEvidenceRecord = resJson.record;
        const current = loadLocalCache();
        const idx = current.findIndex((r) => r.id === record.id || r.fileId === record.fileId);
        if (idx !== -1) current[idx] = record;
        else current.unshift(record);
        persistLocalCache(current);
        throw new Error(resJson.error || "Evidence processing failed on server");
      } else {
        throw new Error(resJson.error || "Failed to process evidence");
      }
    } catch (err: any) {
      console.error("Error in universalEvidenceService.registerAndProcess:", err);
      throw err;
    }
  },

  /**
   * Binds an existing evidence record to a complaint or FIR number persistently
   */
  async bindToCase(recordIdOrFileId: string, caseId: string, caseNumber?: string): Promise<boolean> {
    try {
      const records = structuredClone(loadLocalCache());
      const target = records.find((r) => r.id === recordIdOrFileId || r.fileId === recordIdOrFileId);
      if (!target) return false;

      target.caseId = caseId;
      if (caseNumber) target.caseNumber = caseNumber;
      target.updatedAt = new Date().toISOString();

      // Persist to server backend
      await checkedEvidenceRequest("/api/evidence/store", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: target.id,
          updates: { caseId, caseNumber, updatedAt: target.updatedAt },
          auditEntry: {
            id: `aud_${Date.now()}`,
            action: "FIELD_EDITED",
            performedBy: "System Binder",
            timestamp: target.updatedAt,
            details: `Bound evidence to Case ID: ${caseId}, Case No: ${caseNumber || "N/A"}.`,
          },
        }),
      });

      persistLocalCache(records);
      return true;
    } catch (err) {
      console.warn("Could not bind evidence to case on server:", err);
      return false;
    }
  },

  /**
   * Allows authorized officers to review, correct, and verify extracted structured data with audit history
   */
  async verifyAndCorrect(params: {
    recordId: string;
    updatedData: Partial<ProcessedEvidenceStructuredData>;
    officerName: string;
    officerRole: string;
    verificationNotes?: string;
  }): Promise<UniversalEvidenceRecord> {
    const records = structuredClone(loadLocalCache());
    const idx = records.findIndex((r) => r.id === params.recordId || r.fileId === params.recordId);
    if (idx === -1) throw new Error("Evidence record not found");

    const current = records[idx];
    const nowIso = new Date().toISOString();

    const updatedStructuredData: ProcessedEvidenceStructuredData = {
      ...current.structuredData,
      ...params.updatedData,
    };

    const updatedRecord: UniversalEvidenceRecord = {
      ...current,
      structuredData: updatedStructuredData,
      verificationStatus: "HUMAN_VERIFIED",
      updatedAt: nowIso,
      auditTrail: [
        ...(current.auditTrail || []),
        {
          id: `aud_${Date.now()}`,
          action: "HUMAN_VERIFIED",
          performedBy: params.officerName,
          performedByRole: params.officerRole,
          timestamp: nowIso,
          details: `Structured fields reviewed and human-verified. ${params.verificationNotes || ""}`.trim(),
        },
      ],
    };

    records[idx] = updatedRecord;
    // Save to server database
    await checkedEvidenceRequest("/api/evidence/store", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: updatedRecord.id,
        updates: {
          structuredData: updatedRecord.structuredData,
          verificationStatus: "HUMAN_VERIFIED",
          updatedAt: nowIso,
        },
        auditEntry: updatedRecord.auditTrail[updatedRecord.auditTrail.length - 1],
      }),
    });

    persistLocalCache(records);
    return updatedRecord;
  },

  /**
   * Safe retry option for failed processing jobs without duplicating or losing raw files
   */
  async retryProcessing(recordId: string, officerName: string): Promise<UniversalEvidenceRecord> {
    const records = loadLocalCache();
    const record =
      this.getByFileId(recordId) ||
      records.find((r) => r.id === recordId || r.fileId === recordId);
    if (!record) throw new Error("Evidence record not found");

    // Immediately reflect PROCESSING in cache so UI reacts with live spinner instantly
    const idx = records.findIndex((r) => r.id === record.id || r.fileId === record.fileId);
    if (idx !== -1) {
      records[idx] = {
        ...records[idx],
        processingStatus: "PROCESSING",
        errorMessage: undefined,
      };
      persistLocalCache(records);
    }

    return this.registerAndProcess({
      fileId: record.fileId,
      fileName: record.rawDocument?.fileName || "evidence_document.pdf",
      dataUrl: record.rawDocument?.dataUrl,
      caseId: record.caseId,
      caseNumber: record.caseNumber,
      module: record.module,
      uploadedBy: officerName,
      forceReprocess: true,
    });
  },

  /**
   * Permanently deletes an evidence record when deleted by authorized officer
   */
  async deleteByDocumentId(fileIdOrRecordId: string): Promise<boolean> {
    try {
      const records = loadLocalCache();
      const updated = records.filter(
        (r) => r.id !== fileIdOrRecordId && r.fileId !== fileIdOrRecordId
      );
      await checkedEvidenceRequest(`/api/evidence/store?fileId=${encodeURIComponent(fileIdOrRecordId)}`, {
        method: "DELETE",
      });
      persistLocalCache(updated);
      return true;
    } catch (err) {
      console.warn("Could not delete evidence from server:", err);
      return false;
    }
  },

  /**
   * Correct evidence metadata on a record. The uploader (owner) can always edit
   * their own evidence; the Developer Admin override is handled the same way by
   * the server. The original owner is preserved and an audit entry is appended.
   */
  async updateMetadata(
    recordIdOrFileId: string,
    patch: {
      verifiedDocumentTitle?: string;
      documentCategory?: string;
      documentSubCategory?: string;
      caseNumber?: string;
      /** Back-date the stored upload time (ISO string). */
      uploadedAt?: string;
    },
    editor?: { name?: string; role?: string }
  ): Promise<UniversalEvidenceRecord> {
    const records = loadLocalCache();
    const record = records.find(
      (r) => r.id === recordIdOrFileId || r.fileId === recordIdOrFileId
    );
    if (!record) throw new Error("Evidence record not found");
    const response = await checkedEvidenceRequest("/api/evidence/store", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: record.id,
        updates: {
          ...(patch.caseNumber !== undefined ? { caseNumber: patch.caseNumber } : {}),
          structuredData: {
            ...record.structuredData,
            ...(patch.verifiedDocumentTitle !== undefined
              ? { verifiedDocumentTitle: patch.verifiedDocumentTitle }
              : {}),
            ...(patch.documentCategory !== undefined
              ? { documentCategory: patch.documentCategory }
              : {}),
            ...(patch.documentSubCategory !== undefined
              ? { documentSubCategory: patch.documentSubCategory }
              : {}),
          } as UniversalEvidenceRecord["structuredData"],
          ...(patch.uploadedAt !== undefined
            ? { rawDocument: { uploadedAt: patch.uploadedAt } }
            : {}),
        },
        auditEntry: {
          action: editor?.role === "SUPER_ADMIN" ? "DEV_ADMIN_METADATA_EDIT" : "EVIDENCE_METADATA_EDIT",
          performedBy: editor?.name || "Officer",
          performedByRole: editor?.role || "OFFICER",
          details: `${editor?.name || "Officer"} corrected evidence metadata (${Object.keys(patch).join(", ")})`,
          timestamp: new Date().toISOString(),
        },
      }),
    });
    const data = await response.json();
    const updated = data.record as UniversalEvidenceRecord;
    persistLocalCache(records.map((r) => (r.id === updated.id ? updated : r)));
    return updated;
  },

  /** Developer Admin override wrapper (kept for existing callers). */
  async updateMetadataAsDeveloper(
    recordIdOrFileId: string,
    patch: { verifiedDocumentTitle?: string; documentCategory?: string; documentSubCategory?: string; caseNumber?: string }
  ): Promise<UniversalEvidenceRecord> {
    return this.updateMetadata(recordIdOrFileId, patch, { name: "Developer Admin", role: "SUPER_ADMIN" });
  },

  /**
   * Replace the original file of an evidence record (uploader only; the server
   * also accepts the Developer Admin). The new SHA-256 is computed server-side.
   */
  async replaceFile(
    recordIdOrFileId: string,
    file: { fileName: string; dataUrl: string; fileType?: string; mimeType?: string; fileSize?: number; uploadedAt?: string },
    editor?: { name?: string; role?: string }
  ): Promise<UniversalEvidenceRecord> {
    const records = loadLocalCache();
    const record = records.find(
      (r) => r.id === recordIdOrFileId || r.fileId === recordIdOrFileId
    );
    if (!record) throw new Error("Evidence record not found");
    const response = await checkedEvidenceRequest("/api/evidence/store", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: record.id,
        updates: {
          rawDocument: {
            fileName: file.fileName,
            dataUrl: file.dataUrl,
            fileType: file.fileType || record.rawDocument.fileType,
            mimeType: file.mimeType || record.rawDocument.mimeType,
            fileSize: file.fileSize ?? record.rawDocument.fileSize,
            ...(file.uploadedAt ? { uploadedAt: file.uploadedAt } : {}),
          },
        },
        auditEntry: {
          action: "EVIDENCE_FILE_REPLACED",
          performedBy: editor?.name || "Officer",
          performedByRole: editor?.role || "OFFICER",
          details: `Replaced file ${record.rawDocument.fileName} with ${file.fileName}`,
          timestamp: new Date().toISOString(),
        },
      }),
    });
    const data = await response.json();
    const updated = data.record as UniversalEvidenceRecord;
    persistLocalCache(records.map((r) => (r.id === updated.id ? updated : r)));
    return updated;
  },

  /**
   * Developer Admin override: delete any officer's evidence metadata record.
   */
  async deleteAsDeveloper(recordIdOrFileId: string): Promise<boolean> {
    const records = loadLocalCache();
    const record = records.find(
      (r) => r.id === recordIdOrFileId || r.fileId === recordIdOrFileId
    );
    await checkedEvidenceRequest(
      `/api/evidence/store?id=${encodeURIComponent(record?.id || recordIdOrFileId)}`,
      { method: "DELETE" }
    );
    persistLocalCache(
      records.filter((r) => r.id !== (record?.id || recordIdOrFileId) && r.fileId !== recordIdOrFileId)
    );
    return true;
  },

  /** Delete an evidence record (uploader, or Developer Admin via the server). */
  async deleteEvidence(recordIdOrFileId: string): Promise<boolean> {
    return this.deleteAsDeveloper(recordIdOrFileId);
  },

  /**
   * Fetches system-wide storage optimization metrics and file records
   */
  async getStorageOptimizationStats(): Promise<{
    stats: any;
    records: any[];
  }> {
    try {
      const res = await fetch("/api/evidence/compress", { method: "GET" });
      if (res.ok) {
        const data = await res.json();
        return {
          stats: data.stats,
          records: data.records || [],
        };
      }
    } catch (err) {
      console.warn("Could not fetch storage optimization stats:", err);
    }
    return {
      stats: null,
      records: [],
    };
  },

  /**
   * Triggers lossless compression and verification for a specific evidence record
   */
  async compressRecord(recordId: string): Promise<UniversalEvidenceRecord | null> {
    try {
      const res = await fetch("/api/evidence/compress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recordId }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.record) {
          const records = loadLocalCache();
          const idx = records.findIndex((r) => r.id === data.record.id);
          if (idx !== -1) {
            records[idx] = data.record;
            persistLocalCache(records);
          }
          return data.record;
        }
      }
    } catch (err) {
      console.error("Failed to compress record:", err);
    }
    return null;
  },

  /**
   * Triggers batch lossless compression across all stored case documents
   */
  async batchCompressAll(force: boolean = false): Promise<any> {
    try {
      const res = await fetch("/api/evidence/compress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batch: true, force }),
      });
      if (res.ok) {
        const data = await res.json();
        await this.syncFromServer();
        return data;
      }
    } catch (err) {
      console.error("Batch compression failed:", err);
    }
    return null;
  },
};
