import { readEvidenceStore, writeEvidenceStore } from "@/services/processedEvidenceStore";
import { canAccessEvidenceCase, canReadCaseEvidence } from "@/services/evidenceCaseAccess";
import {evidenceOwner} from "@/lib/evidenceOwnership";
import { apiAccess } from "@/lib/apiSecurity";
import { after, NextRequest, NextResponse } from "next/server";
import { authorizedAnalysisFir, refreshCaseAnalysis } from "@/services/caseAnalysisService";
import type { UserSession } from "@/types";
import { UniversalEvidenceRecord } from "@/types/evidence";
import { isDeveloperAdmin } from "@/lib/developerAdmin";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

export const maxDuration = 180;

function scheduleCaseComparisons(records: UniversalEvidenceRecord[], user: UserSession) {
  const ids = [...new Set(records.filter(r => r.module === 'FIR' && r.caseId).map(r => r.caseId!))];
  if (!ids.length) return;
  after(async () => {
    for (const id of ids) try {
      const fir = await authorizedAnalysisFir(id, user);
      if (fir) await refreshCaseAnalysis(fir, user);
    } catch (error) { console.error('Evidence saved; case comparison refresh failed:', error); }
  });
}



export async function GET(req: NextRequest) {
  const apiUser = await apiAccess(req); if (apiUser instanceof Response) return apiUser;

  try {
    const { searchParams } = new URL(req.url);
    const caseId = searchParams.get("caseId");
    const caseNumber = searchParams.get("caseNumber");
    const fileId = searchParams.get("fileId");
    const sha256Hash = searchParams.get("sha256Hash");
    const recordId = searchParams.get("id");
    const moduleType = searchParams.get("module");

    const fileName = searchParams.get("fileName");

    const rawStore = await readEvidenceStore();
    const accessible = async (records: UniversalEvidenceRecord[]) =>
      (await Promise.all(records.map(async record =>
        await canReadCaseEvidence(apiUser, record) ? record : null
      ))).filter((record): record is UniversalEvidenceRecord => record !== null);

    if (recordId) {
      const candidate = rawStore.find((r) => r.id === recordId);
      const record = candidate && await canReadCaseEvidence(apiUser, candidate) ? candidate : null;
      return NextResponse.json({ success: true, record });
    }

    if (fileId) {
      const candidate = rawStore.find((r) => r.fileId === fileId || r.id === fileId);
      const record = candidate && await canReadCaseEvidence(apiUser, candidate) ? candidate : null;
      return NextResponse.json({ success: true, record });
    }

    if (fileName) {
      const cleanName = fileName.toLowerCase().trim();
      const matches = await accessible(rawStore.filter(
        (r) =>
          (!caseId || r.caseId === caseId) &&
          ((r.rawDocument?.fileName || "").toLowerCase().trim() === cleanName ||
            ((r.rawDocument as any)?.originalFileName || "").toLowerCase().trim() === cleanName ||
            (r.structuredData?.classifiedDocumentName || "").toLowerCase().trim() === cleanName)
      ));
      if (matches.length > 1) return Response.json({ error: "Several files share this name. Select the evidence by its unique ID." }, { status: 409 });
      if (matches.length === 1) {
        return NextResponse.json({ success: true, record: matches[0] });
      }
    }

    if (sha256Hash) {
      const candidates = rawStore.filter(
        (r) => r.rawDocument?.sha256Hash === sha256Hash && r.processingStatus === "COMPLETED"
      );
      for (const candidate of candidates) {
        if (await canReadCaseEvidence(apiUser, candidate)) {
          return NextResponse.json({ success: true, record: candidate });
        }
      }
      return NextResponse.json({ success: true, record: null });
    }

    let candidates = rawStore;

    if (caseId) {
      candidates = candidates.filter((r) => r.caseId === caseId);
    }

    if (caseNumber) {
      const cleanNum = caseNumber.toLowerCase().trim();
      candidates = candidates.filter((r) => (r.caseNumber || "").toLowerCase().trim() === cleanNum);
    }

    if (moduleType) {
      candidates = candidates.filter((r) => r.module === moduleType);
    }

    const results = await accessible(candidates);
    return NextResponse.json({ success: true, count: results.length, records: results });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const apiUser = await apiAccess(req); if (apiUser instanceof Response) return apiUser;

  try {
    const body = await req.json();
    const store = await readEvidenceStore();

    if (Array.isArray(body.records)) {
      const incomingList: UniversalEvidenceRecord[] = body.records;
      const updatedStore = [...store];

      for (const inc of incomingList) {
        if (!inc.id) inc.id = `ev_rec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        inc.updatedAt = new Date().toISOString();
        if (!inc.createdAt) inc.createdAt = inc.updatedAt;

        const existingIdx = updatedStore.findIndex(
          (r) => r.id === inc.id || (inc.fileId && r.fileId === inc.fileId)
        );

        if (existingIdx !== -1 && evidenceOwner(updatedStore[existingIdx]) !== apiUser.id) return Response.json({error:"Evidence belongs to another officer"},{status:403});
        inc.ownerId=apiUser.id;
        if (existingIdx !== -1) {
          // Metadata synchronization must never replace the original uploaded bytes.
          const current = updatedStore[existingIdx];
          if (current.caseId && inc.caseId && current.caseId !== inc.caseId) {
            return Response.json({error:'Evidence is already bound to another case.'},{status:409});
          }
          inc.caseId = current.caseId || inc.caseId;
          inc.module = current.module;
          inc.rawDocument = current.rawDocument;
          inc.fileId = updatedStore[existingIdx].fileId;
          if (!await canAccessEvidenceCase(apiUser, inc)) return Response.json({error:'Case access denied.'},{status:403});
          updatedStore[existingIdx] = {
            ...updatedStore[existingIdx],
            ...inc,
            auditTrail: [
              ...(updatedStore[existingIdx].auditTrail || []),
              ...(inc.auditTrail || []),
            ],
          };
        } else {
          if (!await canAccessEvidenceCase(apiUser, inc)) return Response.json({error:'Case access denied.'},{status:403});
          updatedStore.unshift(inc);
        }
      }

      await writeEvidenceStore(updatedStore);
      scheduleCaseComparisons(incomingList, apiUser);
      return NextResponse.json({ success: true, count: incomingList.length });
    }

    if (body.record) {
      const inc: UniversalEvidenceRecord = body.record;
      if (!inc.id) inc.id = `ev_rec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      inc.updatedAt = new Date().toISOString();
      if (!inc.createdAt) inc.createdAt = inc.updatedAt;

      const updatedStore = [...store];
      const existingIdx = updatedStore.findIndex(
        (r) => r.id === inc.id || (inc.fileId && r.fileId === inc.fileId)
      );

      if (existingIdx !== -1 && evidenceOwner(updatedStore[existingIdx]) !== apiUser.id) return Response.json({error:"Evidence belongs to another officer"},{status:403});
      inc.ownerId=apiUser.id;
      if (existingIdx !== -1) {
        const current = updatedStore[existingIdx];
        if (current.caseId && inc.caseId && current.caseId !== inc.caseId) {
          return Response.json({error:'Evidence is already bound to another case.'},{status:409});
        }
        inc.rawDocument = current.rawDocument;
        inc.fileId = current.fileId;
        inc.caseId = current.caseId || inc.caseId;
        inc.module = current.module;
        if (!await canAccessEvidenceCase(apiUser, inc)) return Response.json({error:'Case access denied.'},{status:403});
        updatedStore[existingIdx] = {
          ...updatedStore[existingIdx],
          ...inc,
          auditTrail: [
            ...(updatedStore[existingIdx].auditTrail || []),
            ...(inc.auditTrail || []),
          ],
        };
      } else {
        if (!await canAccessEvidenceCase(apiUser, inc)) return Response.json({error:'Case access denied.'},{status:403});
        updatedStore.unshift(inc);
      }

      await writeEvidenceStore(updatedStore);
      scheduleCaseComparisons([inc], apiUser);
      return NextResponse.json({ success: true, record: inc });
    }

    return NextResponse.json({ success: false, error: "Invalid payload: record or records expected." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const apiUser = await apiAccess(req); if (apiUser instanceof Response) return apiUser;

  try {
    const body = await req.json();
    const { id, fileId, updates, auditEntry } = body;

    if (!id && !fileId) {
      return NextResponse.json({ success: false, error: "id or fileId required" }, { status: 400 });
    }

    const store = await readEvidenceStore();
    const idx = store.findIndex((r) => (!!id && r.id === id) || (!!fileId && r.fileId === fileId));

    if (idx === -1) {
      return NextResponse.json({ success: false, error: "Evidence record not found" }, { status: 404 });
    }

    const current = store[idx];
    if (!await canAccessEvidenceCase(apiUser, {module:current.module, caseId:current.caseId || updates?.caseId})) return Response.json({error:'Case access denied.'},{status:403});
    const developerEdit = isDeveloperAdmin(apiUser);
    if (!developerEdit && evidenceOwner(current) !== apiUser.id) return Response.json({error:"Evidence belongs to another officer"},{status:403});
    if(current.caseId && updates?.caseId && updates.caseId !== current.caseId)return Response.json({error:"Evidence is already bound to another case."},{status:409});
    // The uploader (or Developer Admin) may correct/replace the original file
    // and its metadata. The new hash is recomputed so duplicate detection and
    // integrity checks follow the replaced file.
    const rawPatch = updates?.rawDocument && typeof updates.rawDocument === "object"
      ? (updates.rawDocument as Partial<UniversalEvidenceRecord["rawDocument"]>)
      : null;
    const nextRaw = rawPatch ? { ...current.rawDocument, ...rawPatch } : current.rawDocument;
    if (
      rawPatch?.dataUrl &&
      typeof rawPatch.dataUrl === "string" &&
      rawPatch.dataUrl !== current.rawDocument?.dataUrl
    ) {
      const match = /^data:[^;]+;base64,(.+)$/.exec(rawPatch.dataUrl);
      if (match) nextRaw.sha256Hash = createHash("sha256").update(Buffer.from(match[1], "base64")).digest("hex");
    }
    const updated: UniversalEvidenceRecord = {
      ...current,
      ...updates,
      id:current.id,fileId:current.fileId,module:current.module,caseId:current.caseId || updates?.caseId,ownerId:developerEdit ? evidenceOwner(current) : apiUser.id,rawDocument:nextRaw,
      updatedAt: new Date().toISOString(),
      auditTrail: auditEntry ? [...(current.auditTrail || []), {...auditEntry,performedBy:apiUser.name,performedByRole:apiUser.role,timestamp:new Date().toISOString()}] : current.auditTrail,
    };

    store[idx] = updated;
    await writeEvidenceStore(store);

    scheduleCaseComparisons([updated], apiUser);

    return NextResponse.json({ success: true, record: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const apiUser = await apiAccess(req); if (apiUser instanceof Response) return apiUser;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const fileId = searchParams.get("fileId");
    const caseId = searchParams.get("caseId");

    if (!id && !fileId && !caseId) {
      return NextResponse.json({ success: false, error: "id, fileId, or caseId is required" }, { status: 400 });
    }

    let store = await readEvidenceStore();
    const originalStore = store;
    const initialCount = store.length;

    const developerDelete = isDeveloperAdmin(apiUser);
    const matches = store.filter(record => (developerDelete || evidenceOwner(record) === apiUser.id) && (
      id ? record.id === id : fileId ? record.fileId === fileId || record.id === fileId : record.caseId === caseId
    ));
    for (const record of matches) {
      if (!await canAccessEvidenceCase(apiUser, record)) {
        return Response.json({error:'Case access denied.'},{status:403});
      }
    }
    if (developerDelete && matches.length) {
      const dir = path.join(process.cwd(), 'prisma', 'backup', 'dev-admin', 'EvidenceStore');
      await fs.mkdir(dir, { recursive: true });
      for (const record of matches) {
        await fs.writeFile(path.join(dir, `${record.id}.json`), JSON.stringify({ at: Date.now(), row: record }), 'utf8');
      }
      await fs.appendFile(
        path.join(process.cwd(), 'prisma', 'backup', 'dev-admin', 'audit.log'),
        JSON.stringify({ at: new Date().toISOString(), action: 'delete-evidence-metadata', table: 'UniversalEvidenceRecord', ids: matches.map(record => record.id), by: apiUser.id }) + '\n',
        'utf8'
      );
    }
    const removed = new Set(matches);
    store = store.filter(record => !removed.has(record));

    await writeEvidenceStore(store);
    scheduleCaseComparisons(originalStore.filter(r => !store.some(next => next.id === r.id)), apiUser);
    return NextResponse.json({ success: true, deletedCount: initialCount - store.length });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
