import { isMhcOrMmRole } from "@/lib/officerRoles";
import { ComplaintItem, ComplaintDocumentItem, ComplaintEvidenceAttachment, UserSession } from "@/types";
import { ComplaintService } from "./complaintService";
import { type ProcessedComplaintDocumentRecord, complaintAutoFillService } from "./complaintAutoFillService";
import { universalEvidenceService } from "./universalEvidenceService";
import { convertKrutiDevIfDetected } from "@/utils/universalDocumentParser";
import { summarizeCase } from "@/lib/caseWritingClient";

const ANALYSIS_CACHE_STORAGE_KEY = "cms_complaint_analysis_cache_v1";

function getCachedAnalysis(complaintId: string): { aiAnalysis?: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(ANALYSIS_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const item = parsed[complaintId];
    if (item && item.aiAnalysis) return item;
  } catch {}
  return null;
}

function setCachedAnalysis(complaintId: string, data: { aiAnalysis?: string }) {
  if (typeof window === "undefined" || !data.aiAnalysis) return;
  try {
    const raw = localStorage.getItem(ANALYSIS_CACHE_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    parsed[complaintId] = {
      ...parsed[complaintId],
      ...data,
      cachedAt: new Date().toISOString(),
    };
    localStorage.setItem(ANALYSIS_CACHE_STORAGE_KEY, JSON.stringify(parsed));
  } catch {}
}

export interface IdentifiedPerson {
  id: string;
  name: string;
  role: 'Complainant' | 'Respondent / Accused' | 'Witness' | 'Victim' | 'Informant' | 'Other / Related';
  fatherOrSpouse?: string;
  phone?: string;
  address?: string;
  age?: number | string;
  gender?: string;
  source: 'Overview' | 'Document' | 'Enquiry Note';
  documentName?: string;
  details?: string;
}

export interface ExtractedDocumentInfo {
  id: string;
  fileName: string;
  fileCategory: string;
  isReadable: boolean;
  extractedText?: string;
  unreadableReason?: string;
  identifiedPersonsCount: number;
}

export interface ComplaintAnalysisReport {
  complaintId: string;
  complaintNumber: string;
  shortTitle: string;
  overviewSummary: string;
  aiAnalysis?: string;
  aiAnalysisError?: string;
  identifiedPersons: IdentifiedPerson[];
  extractedDocuments: ExtractedDocumentInfo[];
  unreadableDocuments: Array<{ fileName: string; reason: string }>;
  missingInformationFlags: string[];
  conflictingInformationFlags: string[];
  incidentDate?: string;
  incidentPlace?: string;
  allegationsBrief?: string;
  sectionsOfLaw?: string;
  policeStation?: string;
  district?: string;
}

/**
 * Builds a friendly, readable short title for complaint dropdowns
 */
export function getComplaintShortTitle(c: ComplaintItem): string {
  const accusedName = c.accusedList?.[0]?.name ? ` vs ${c.accusedList[0].name}` : "";
  const cat = c.categoryDisplay || (c.category ? c.category.replace(/_/g, " ") : "General Complaint");
  return `${c.complaintNumber} — ${c.complainantName}${accusedName} (${cat})`;
}

/**
 * Fetches complaints strictly filtered by the user's role and assigned EO
 */
export async function getAuthorizedComplaintsForUser(user: UserSession): Promise<ComplaintItem[]> {
  const isSupervisory =
    user.role === "SHO" ||
    isMhcOrMmRole(user.role) ||
    user.role === "DSP_SUBDIV" ||
    user.role === "SP_DISTRICT" ||
    user.role === "SUPER_ADMIN" ||
    user.id === "usr_sho_1";

  const isEo = !isSupervisory;
  const eoFilterParam = isEo ? (user.pno || user.name) : undefined;

  const complaints = await ComplaintService.getComplaints({
    assignedEo: eoFilterParam,
    viewerRole: user.role,
  });

  return complaints || [];
}

/**
 * Parses and extracts readable text from document items
 */
async function extractTextFromDocumentItem(
  doc: ComplaintDocumentItem | ComplaintEvidenceAttachment
): Promise<{ text: string; isReadable: boolean; unreadableReason?: string }> {
  // 1. If explicit description or pre-parsed text exists
  const candidateText = (doc as ComplaintDocumentItem).description || "";
  const dataUrl = (doc as any).dataUrl || (doc as any).fileUrl || "";
  const fileName = (doc as any).name || (doc as any).fileName || "document";
  const lowerName = fileName.toLowerCase();

  // If plain text or html
  if (dataUrl.startsWith("data:text/plain") || dataUrl.startsWith("data:text/html") || dataUrl.startsWith("data:text/csv")) {
    try {
      const base64Content = dataUrl.split(",")[1];
      if (base64Content) {
        const decoded = decodeURIComponent(escape(atob(base64Content)));
        if (decoded.trim()) {
          return { text: convertKrutiDevIfDetected(decoded), isReadable: true };
        }
      }
    } catch {}
  }

  // If base64 PDF
  if (dataUrl.startsWith("data:application/pdf") || lowerName.endsWith(".pdf")) {
    try {
      const base64Content = dataUrl.split(",")[1];
      if (base64Content) {
        const binary = atob(base64Content.slice(0, 500000));
        const btMatches = binary.match(/BT[\s\S]*?ET/g) || [];
        const textLines: string[] = [];
        for (const block of btMatches) {
          const tjMatches = block.match(/\(([^)]*)\)\s*Tj/g) || [];
          for (const tj of tjMatches) {
            const inner = tj.replace(/^\(|\)\s*Tj$/g, "");
            if (inner.trim().length > 1) textLines.push(inner.trim());
          }
        }
        if (textLines.length > 0) {
          return { text: convertKrutiDevIfDetected(textLines.join("\n")), isReadable: true };
        }
      }
    } catch {}
  }

  // If candidate text exists
  if (candidateText && candidateText.length > 20 && !candidateText.startsWith("Uploaded")) {
    return { text: candidateText, isReadable: true };
  }

  // Scanned image or binary without clear text layer
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg") || lowerName.endsWith(".png") || lowerName.endsWith(".webp")) {
    return {
      text: "",
      isReadable: false,
      unreadableReason: "Scanned photo/image without optical text stream. Content not included in automated text generation.",
    };
  }

  if (lowerName.endsWith(".mp3") || lowerName.endsWith(".wav") || lowerName.endsWith(".m4a") || lowerName.endsWith(".mp4")) {
    return {
      text: "",
      isReadable: false,
      unreadableReason: "Audio/Video evidence recording without auto-transcription transcript.",
    };
  }

  return {
    text: candidateText || "",
    isReadable: Boolean(candidateText && candidateText.trim().length > 0),
    unreadableReason: !candidateText ? "Encrypted or binary document format without readable text stream." : undefined,
  };
}

/**
 * Extracts named individuals from freeform text
 */
const IGNORED_PERSON_TOKENS = new Set([
  "police",
  "inspector",
  "station",
  "sub-inspector",
  "department",
  "haryana",
  "district",
  "respected",
  "sir",
  "par",
  "per",
  "party",
  "parties",
  "opposite",
  "person",
  "unknown",
  "na",
  "n/a",
  "none",
  "nil",
  "record",
  "details",
  "complaint",
  "accused",
  "witness",
  "complainant",
  "statement",
  "statements",
]);

function isValidExtractedPersonName(name: string): boolean {
  const cleaned = name.replace(/[:,\-]/g, "").trim().toLowerCase();
  if (cleaned.length <= 2) return false;
  if (IGNORED_PERSON_TOKENS.has(cleaned)) return false;
  return true;
}

function extractPersonsFromText(
  text: string,
  sourceName: string
): IdentifiedPerson[] {
  if (!text || text.trim().length < 5) return [];

  const persons: IdentifiedPerson[] = [];
  const lines = text.split("\n");

  // Regex patterns for Indian legal documents (Hindi & English)
  // e.g. "Babli Devi w/o Gurdyal Singh", "Chanderpal s/o Ramkishan", "गवाह रमेश कुमार पुत्र श्री श्याम लाल"
  const patterns = [
    /(?:witness|गवाह|statement of|बयान)\s*[:\-]?\s*([A-Za-z\u0900-\u097F]+(?:\s+[A-Za-z\u0900-\u097F]+){0,3})(?:\s*(?:s\/o|w\/o|d\/o|c\/o|सुपुत्र|पुत्र|पत्नी|निवासी|r\/o)\s*([A-Za-z\u0900-\u097F\s]{3,30}))?/i,
    /(?:accused|opposite party|आरोपी|प्रतिवादी|suspect)\s*[:\-]?\s*([A-Za-z\u0900-\u097F]+(?:\s+[A-Za-z\u0900-\u097F]+){0,3})(?:\s*(?:s\/o|w\/o|d\/o|c\/o|सुपुत्र|पुत्र|पत्नी|निवासी|r\/o)\s*([A-Za-z\u0900-\u097F\s]{3,30}))?/i,
    /(?:complainant|informant|परिवादी|शिकायतकर्ता)\s*[:\-]?\s*([A-Za-z\u0900-\u097F]+(?:\s+[A-Za-z\u0900-\u097F]+){0,3})(?:\s*(?:s\/o|w\/o|d\/o|c\/o|सुपुत्र|पुत्र|पत्नी|निवासी|r\/o)\s*([A-Za-z\u0900-\u097F\s]{3,30}))?/i,
  ];

  for (const line of lines) {
    for (const pat of patterns) {
      const match = line.match(pat);
      if (match && match[1]) {
        const rawName = match[1].replace(/[:,\-]/g, "").trim();
        // Ignore generic labels and partial stopwords
        if (isValidExtractedPersonName(rawName)) {
          let role: IdentifiedPerson["role"] = "Other / Related";
          if (line.toLowerCase().includes("witness") || line.includes("गवाह")) role = "Witness";
          else if (line.toLowerCase().includes("accused") || line.includes("आरोपी") || line.includes("प्रतिवादी")) role = "Respondent / Accused";
          else if (line.toLowerCase().includes("complainant") || line.includes("परिवादी")) role = "Complainant";

          persons.push({
            id: `p_txt_${Math.random().toString(36).substring(2, 7)}`,
            name: rawName,
            role,
            fatherOrSpouse: match[2]?.trim(),
            source: "Document",
            documentName: sourceName,
            details: line.trim().slice(0, 80),
          });
        }
      }
    }
  }

  return persons;
}

/**
 * Normalizes person name for deduplication
 */
function normalizeName(name: string): string {
  return (name || "")
    .toLowerCase()
    .replace(/^(mr\.|mrs\.|ms\.|shri|smt\.|sh\.|dr\.|adv\.)\s+/i, "")
    .replace(/[^a-z0-9\u0900-\u097F]/g, "")
    .trim();
}

/**
 * Deep Analysis of a Complaint's Overview, Documents, Attachments and Enquiry Notes
 */
export async function analyzeComplaintWithDocuments(complaint: ComplaintItem): Promise<ComplaintAnalysisReport> {
  await universalEvidenceService.syncFromServer(complaint.id, complaint.complaintNumber);
  const shortTitle = getComplaintShortTitle(complaint);
  const identifiedPersons: IdentifiedPerson[] = [];
  const extractedDocuments: ExtractedDocumentInfo[] = [];
  const unreadableDocuments: Array<{ fileName: string; reason: string }> = [];
  const missingInformationFlags: string[] = [];
  const conflictingInformationFlags: string[] = [];

  // 1. Process Overview Tab: Primary Complainant
  if (complaint.complainantName) {
    identifiedPersons.push({
      id: `p_complainant_main`,
      name: complaint.complainantName,
      role: "Complainant",
      fatherOrSpouse: complaint.complainantRelativeName || complaint.complainantFatherSpouse,
      phone: complaint.complainantMobile,
      address: complaint.complainantAddress || [complaint.complainantCity, complaint.complainantDistrict].filter(Boolean).join(", "),
      age: complaint.complainantAge,
      gender: complaint.complainantGender,
      source: "Overview",
      details: "Main complainant identified in complaint intake registration.",
    });
  } else {
    missingInformationFlags.push("Complainant name is missing from complaint intake record.");
  }

  // Additional Complainants (if any)
  if (Array.isArray(complaint.additionalComplainants)) {
    complaint.additionalComplainants.forEach((ac, idx) => {
      if (ac.name) {
        identifiedPersons.push({
          id: `p_complainant_add_${idx}`,
          name: ac.name,
          role: "Complainant",
          fatherOrSpouse: ac.relativeName,
          phone: ac.mobile,
          address: ac.presentAddress || ac.permanentAddress || "",
          age: ac.age,
          gender: ac.gender,
          source: "Overview",
          details: `Joint complainant #${idx + 2}.`,
        });
      }
    });
  }

  // Accused / Opposite Party List
  if (Array.isArray(complaint.accusedList) && complaint.accusedList.length > 0) {
    complaint.accusedList.forEach((acc, idx) => {
      if (acc.name && acc.name.trim().length > 0) {
        identifiedPersons.push({
          id: `p_accused_${(acc as any).id || idx}`,
          name: acc.name,
          role: "Respondent / Accused",
          fatherOrSpouse: acc.fatherName,
          phone: acc.phone,
          address: acc.address,
          age: (acc as any).age,
          gender: (acc as any).gender,
          source: "Overview",
          details: acc.alias ? `Opposite party / named suspect (Alias: "${acc.alias}").` : "Opposite party / named suspect in complaint.",
        });
      }
    });
  } else if ((complaint as any).accusedName && String((complaint as any).accusedName).trim().length > 0) {
    identifiedPersons.push({
      id: "p_accused_root",
      name: (complaint as any).accusedName,
      role: "Respondent / Accused",
      fatherOrSpouse: (complaint as any).accusedFather || (complaint as any).accusedFatherName,
      phone: (complaint as any).accusedPhone || (complaint as any).accusedMobile,
      address: (complaint as any).accusedAddress,
      source: "Overview",
      details: "Named opposite party in complaint intake registration.",
    });
  } else {
    missingInformationFlags.push("No named opposite party / accused specified in complaint record.");
  }

  // 2. Process Enquiry Notes: Extract Witnesses and Statements
  if (Array.isArray(complaint.enquiryNotes) && complaint.enquiryNotes.length > 0) {
    complaint.enquiryNotes.forEach((n, idx) => {
      const notePersons = extractPersonsFromText(n.content || "", `Enquiry Note #${idx + 1}`);
      notePersons.forEach((np) => {
        identifiedPersons.push({
          ...np,
          source: "Enquiry Note",
        });
      });
    });
  }

  // 3. Process Documents Subtab: Attachments & Uploaded Documents
  const allDocs = [
    ...(complaint.documents || []),
    ...(complaint.attachments || []).map((att) => ({
      id: `att_${att.id}`,
      complaintId: complaint.id,
      fileName: att.name,
      fileCategory: att.category?.toUpperCase() || "DOCUMENT",
      uploadedBy: complaint.registeredBy || "Officer",
      uploadedAt: att.uploadedAt || complaint.createdAt,
      fileSize: typeof att.size === "number" ? `${(att.size / 1024).toFixed(1)} KB` : String(att.size || "10 KB"),
      dataUrl: att.dataUrl,
      description: att.description,
    })),
  ];

  // Remove duplicates by fileName
  const uniqueDocs = allDocs.filter(
    (d, i, arr) => arr.findIndex((x) => (x.fileName || "").toLowerCase() === (d.fileName || "").toLowerCase()) === i
  );

  for (const doc of uniqueDocs) {
    // 1. Check Universal Evidence Store (Process Once and Reuse Everywhere)
    const cleanId = doc.id?.replace(/^(?:att_|doc_|doc_att_)/, "");
    const universalRecord =
      (doc.id ? universalEvidenceService.getByFileId(doc.id) : null) ||
      (cleanId ? universalEvidenceService.getByFileId(cleanId) : null) ||
      ((doc as any).processedRecordId ? universalEvidenceService.getByFileId((doc as any).processedRecordId) : null) ||
      (doc.fileName ? universalEvidenceService.getByFileName(doc.fileName, complaint.id) : null) ||
      (doc.fileName ? universalEvidenceService.getByFileName(doc.fileName, complaint.complaintNumber) : null);

    // 2. Check legacy complaintAutoFillService
    const embeddedRecord = (complaint.processedDocuments as ProcessedComplaintDocumentRecord[] | undefined)?.find((r: any) => r.documentId === doc.id || r.documentId === cleanId || r.id === (doc as any).processedRecordId || r.rawDocument?.fileName === doc.fileName);
    const cachedRecord = embeddedRecord ||
      (universalRecord ? null :
      (doc.id ? complaintAutoFillService.getByDocumentId(doc.id) : null) ||
      (cleanId ? complaintAutoFillService.getByDocumentId(cleanId) : null) ||
      ((doc as any).processedRecordId ? complaintAutoFillService.getByDocumentId((doc as any).processedRecordId) : null) ||
      (doc.fileName ? complaintAutoFillService.getByFileName(doc.fileName, complaint.id) : null) ||
      (doc.fileName ? complaintAutoFillService.getByFileName(doc.fileName, complaint.complaintNumber) : null));

    let docPersons: IdentifiedPerson[] = [];

    // Prioritize Universal Persistent Evidence Store
    if (universalRecord?.processingStatus === "COMPLETED" && (universalRecord.extractedText || universalRecord.structuredData?.persons?.length > 0)) {
      const textToUse = universalRecord.extractedText || universalRecord.structuredData.incident?.details || "";

      if (Array.isArray(universalRecord.structuredData?.persons) && universalRecord.structuredData.persons.length > 0) {
        universalRecord.structuredData.persons.forEach((p, idx) => {
          let role: IdentifiedPerson["role"] = "Other / Related";
          const rLow = (p.role || "").toLowerCase();
          if (rLow.includes("complainant") || rLow.includes("प्रार्थी")) role = "Complainant";
          else if (rLow.includes("accused") || rLow.includes("आरोपी")) role = "Respondent / Accused";
          else if (rLow.includes("witness") || rLow.includes("गवाह")) role = "Witness";
          else if (rLow.includes("victim") || rLow.includes("पीड़ित")) role = "Victim";

          docPersons.push({
            id: `p_univ_${doc.id}_${idx}`,
            name: p.name,
            role,
            fatherOrSpouse: p.relativeName,
            phone: p.mobile,
            address: p.address,
            source: "Document",
            documentName: doc.fileName,
            details: `Retrieved from persistent processed evidence database "${doc.fileName}".`,
          });
        });
      } else if (textToUse) {
        docPersons = extractPersonsFromText(textToUse, doc.fileName);
      }

      docPersons.forEach((dp) => identifiedPersons.push(dp));

      extractedDocuments.push({
        id: doc.id,
        fileName: doc.fileName,
        fileCategory: doc.fileCategory || "DOCUMENT",
        isReadable: true,
        extractedText: textToUse,
        identifiedPersonsCount: docPersons.length,
      });
      continue;
    }

    if (cachedRecord && cachedRecord.rawDocument?.rawExtractedText) {
      const cachedText = cachedRecord.rawDocument.rawExtractedText;
      // If cached analysis already identified persons, use them; otherwise extract from cached text
      if (
        Array.isArray(cachedRecord.processedData?.analysis?.identifiedPersons) &&
        cachedRecord.processedData.analysis.identifiedPersons.length > 0
      ) {
        cachedRecord.processedData.analysis.identifiedPersons.forEach((p, idx) => {
          let role: IdentifiedPerson["role"] = "Other / Related";
          const rLow = (p.role || "").toLowerCase();
          if (rLow.includes("complainant") || rLow.includes("प्रार्थी")) role = "Complainant";
          else if (rLow.includes("accused") || rLow.includes("आरोपी")) role = "Respondent / Accused";
          else if (rLow.includes("witness") || rLow.includes("गवाह")) role = "Witness";

          docPersons.push({
            id: `p_cached_${doc.id}_${idx}`,
            name: p.name,
            role,
            fatherOrSpouse: p.fatherOrSpouse,
            phone: p.phone,
            address: p.address,
            source: "Document",
            documentName: doc.fileName,
            details: `Extracted from cached AI processed document "${doc.fileName}".`,
          });
        });
      } else {
        docPersons = extractPersonsFromText(cachedText, doc.fileName);
      }

      docPersons.forEach((dp) => identifiedPersons.push(dp));

      extractedDocuments.push({
        id: doc.id,
        fileName: doc.fileName,
        fileCategory: doc.fileCategory || "DOCUMENT",
        isReadable: true,
        extractedText: cachedText,
        identifiedPersonsCount: docPersons.length,
      });
      continue;
    }

    const res = await extractTextFromDocumentItem(doc);

    if (res.isReadable && res.text) {
      docPersons = extractPersonsFromText(res.text, doc.fileName);
      docPersons.forEach((dp) => identifiedPersons.push(dp));

      extractedDocuments.push({
        id: doc.id,
        fileName: doc.fileName,
        fileCategory: doc.fileCategory || "DOCUMENT",
        isReadable: true,
        extractedText: res.text,
        identifiedPersonsCount: docPersons.length,
      });
    } else {
      const reason = res.unreadableReason || "Unable to read text layer from file.";
      unreadableDocuments.push({
        fileName: doc.fileName,
        reason,
      });

      extractedDocuments.push({
        id: doc.id,
        fileName: doc.fileName,
        fileCategory: doc.fileCategory || "DOCUMENT",
        isReadable: false,
        unreadableReason: reason,
        identifiedPersonsCount: 0,
      });
    }
  }

  // 4. Deduplicate identified persons by normalized name
  const deduplicatedPersons: IdentifiedPerson[] = [];
  const seenNames = new Map<string, IdentifiedPerson>();

  for (const person of identifiedPersons) {
    if (!isValidExtractedPersonName(person.name)) continue;
    const key = normalizeName(person.name);
    if (!key) continue;

    if (!seenNames.has(key)) {
      seenNames.set(key, person);
      deduplicatedPersons.push(person);
    } else {
      // Merge richer info into existing person
      const existing = seenNames.get(key)!;
      if (!existing.fatherOrSpouse && person.fatherOrSpouse) existing.fatherOrSpouse = person.fatherOrSpouse;
      if (!existing.phone && person.phone) existing.phone = person.phone;
      if (!existing.address && person.address) existing.address = person.address;
      if (!existing.age && person.age) existing.age = person.age;
      if (!existing.gender && person.gender) existing.gender = person.gender;
      if (existing.role === "Other / Related" && person.role !== "Other / Related") existing.role = person.role;
    }
  }

  // 5. Flag Missing or Conflicting Information
  if (!complaint.incidentDate) {
    missingInformationFlags.push("Incident date is not specified in complaint intake.");
  }
  if (!complaint.incidentPlace) {
    missingInformationFlags.push("Incident place / occurrence location is not recorded.");
  }
  if (!complaint.complainantMobile) {
    missingInformationFlags.push("Complainant phone number is missing.");
  }

  const primaryAccused = complaint.accusedList?.[0];
  if (primaryAccused && !primaryAccused.phone) {
    missingInformationFlags.push(`Opposite party "${primaryAccused.name}" phone number is not available.`);
  }

  // Conflicting dates check
  if (complaint.incidentDate && complaint.createdAt) {
    const incDate = new Date(complaint.incidentDate);
    const crDate = new Date(complaint.createdAt);
    if (incDate > crDate) {
      conflictingInformationFlags.push(
        `Incident date (${complaint.incidentDate}) is recorded after registration date (${complaint.createdAt.split("T")[0]}).`
      );
    }
  }

  let aiAnalysis: string | undefined;
  let aiAnalysisError: string | undefined;

  // Dropdown selection must not trigger a paid AI summary request.
  aiAnalysis = complaint.processedDocuments?.map((record: any) => record.processedData?.analysis?.overviewSummary || "").filter(Boolean).join("\n\n") || undefined;

  return {
    complaintId: complaint.id,
    complaintNumber: complaint.complaintNumber,
    shortTitle,
    overviewSummary: complaint.incidentDetails || complaint.complaintDescription || "Complaint registered in Station General Registry.",
    aiAnalysis,
    aiAnalysisError,
    identifiedPersons: deduplicatedPersons,
    extractedDocuments,
    unreadableDocuments,
    missingInformationFlags,
    conflictingInformationFlags,
    incidentDate: complaint.incidentDate || complaint.createdAt?.split("T")[0],
    incidentPlace: complaint.incidentPlace,
    allegationsBrief: complaint.complaintDescription || complaint.incidentDetails,
    sectionsOfLaw: complaint.firSections || "Section 173(3) BNSS, 2023",
    policeStation: complaint.policeStation,
    district: complaint.district,
  };
}
