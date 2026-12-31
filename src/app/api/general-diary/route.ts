import { apiAccess, scopeAllowed, forbidden, officerDetails } from "@/lib/apiSecurity";
import { isDeveloperAdmin } from "@/lib/developerAdmin";
import { canEditGdRecord, isRecordCreator } from "@/lib/recordOwnership";
import fs from "node:fs/promises";
import path from "node:path";
import { getActiveStationOfficers } from "@/services/accountMasterService";
import { isMhcOrMmRole, canCreateGdEntryRole } from "@/lib/officerRoles";
import { NextRequest, NextResponse } from "next/server";
import { readMasterLocationReferences, type MasterLocationReferences } from "@/services/masterLocationReferences";
import { Prisma, GDRecord } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  formatGDDateDisplay,
  formatGDTimeDisplay24,
  formatGDTimeDisplay12,
  formatGDDateKey,
  formatGDActivityDateTime,
  startOfDay,
  isGdRecordExpired,
  GD_EXPIRATION_WINDOW_MS,
} from "@/lib/gdDateTime";
import {
  GeneralDiaryRecord,
  GDOfficerParticulars,
  GDRelatedRecords,
  GDAuditLog,
  GDEntryCategory,
  GDStatus,
  GDSource,
} from "@/types/generalDiary";
import {
  getSmartVerifiedSuggestions,
  dismissSuggestionId,
} from "@/services/gdSmartSuggestionService";

// ------------------------------------------------------------------
// 24-Hour Auto-Purge for Unlocked Suggestions & Drafts
// - Deletes suggestions and drafts without any action for >= 24 hours.
// - Locked entries are NEVER touched under PPR 22.48.
// ------------------------------------------------------------------
let lastPrunedAtMs = 0;

async function pruneExpiredSuggestionsAndDrafts(force = false): Promise<number> {
  const nowMs = Date.now();
  if (!force && nowMs - lastPrunedAtMs < 60_000) return 0;
  lastPrunedAtMs = nowMs;
  try {
    const candidates = await prisma.gDRecord.findMany({
      where: {
        isLocked: false,
        status: { in: ["SUGGESTED", "DRAFT"] },
      },
      select: {
        id: true,
        isLocked: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        auditTrailJson: true,
      },
    });

    const expiredIds = candidates
      .filter((row) => isGdRecordExpired(row))
      .map((row) => row.id);

    if (expiredIds.length > 0) {
      await prisma.gDRecord.deleteMany({
        where: { id: { in: expiredIds } },
      });
      console.log(`[GD Auto-Cleanup] Purged ${expiredIds.length} expired GD suggestion/draft record(s).`);
    }

    return expiredIds.length;
  } catch (err) {
    console.warn("Failed to prune expired GD suggestions:", err);
    return 0;
  }
}

// ------------------------------------------------------------------
// CMS-style General Diary backend (Roznamcha, Register No. II)
// - GD numbers are assigned SERVER-side: first entry of the day = 1,
//   strictly sequential, unique per event per day.
// - Date & time are captured from the SERVER clock and are NOT editable.
// - Every entry is persisted in SQLite (searchable forever).
// ------------------------------------------------------------------

const DEFAULT_STATION = "PS City Panipat";
const DEFAULT_DISTRICT = "Panipat";

function generateAuditId(prefix: string = "AUD"): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let hash = "";
  for (let i = 0; i < 8; i++) {
    hash += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${prefix}-${new Date().getFullYear()}-${hash}`;
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

type OfficerPartials = Partial<GDOfficerParticulars>;

function cleanGdNarrative(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/\s*\[नोट:\s*मुंशी[^\]]*\]/gi, "")
    .replace(/\s*\[(AI \/ System Suggestion|Draft saved by MHC)[^\]]*\]/gi, "")
    .trim();
}

function mapRowToRecord(row: GDRecord, locations: MasterLocationReferences): GeneralDiaryRecord {
  const related = parseJson<GDRelatedRecords>(row.relatedRecordsJson, {});
  return {
    id: row.id,
    gdNumber: row.gdNumber,
    sequencePerDay: row.sequencePerDay,
    ...locations.location({ policeStation: row.policeStation, district: row.district }, "name"),
    entryForOfficer: parseJson<GDOfficerParticulars>(row.entryForOfficerJson, {
      name: "Police Officer",
      rank: "Officer",
      beltNumber: "Station Staff",
      pno: "00000000",
    }),
    actualAuthor: parseJson<GDOfficerParticulars>(row.actualAuthorJson, {
      name: "HC Devinder Kumar",
      rank: "Head Constable (MHC)",
      beltNumber: "889/KKR",
      pno: "05192834",
    }),
    typeCode: row.typeCode,
    category: row.category as GDEntryCategory,
    typeDisplay: row.typeDisplay,
    typeDisplayHi: row.typeDisplayHi,
    subject: row.subject,
    narrative: cleanGdNarrative(row.narrative),
    caseType: related.caseType,
    actsAndSections: related.actsAndSections,
    actsAndSectionsList: related.actsAndSectionsList,
    majorAct: related.majorAct,
    // Server-standard CMS display: dd/mm/yyyy HH:mm (24-hour)
    activityDateTime: formatGDActivityDateTime(new Date(row.entryDateTime)),
    officialCreationTimestamp: new Date(row.createdAt).toISOString(),
    verificationTimestamp: row.verificationTimestamp
      ? new Date(row.verificationTimestamp).toISOString()
      : undefined,
    status: row.status as GDStatus,
    source: row.source as GDSource,
    isLocked: row.isLocked,
    verificationAuditId: row.verificationAuditId ?? undefined,
    verifiedBy: parseJson<GDOfficerParticulars | null>(row.verifiedByJson, null) ?? undefined,
    relatedRecords: related,
    attachments: related.attachments || [],
    auditTrail: parseJson<GDAuditLog[]>(row.auditTrailJson, []),
    // Internal sort keys — the register is ordered by GD NUMBER, never by
    // creation time (an old draft added later must take its new sequence slot)
    _sortGdDate: formatGDDateKey(new Date(row.gdDate)),
    _sortEntryMs: new Date(row.entryDateTime).getTime(),
  };
}

function buildOfficer(raw: unknown, fallback: GDOfficerParticulars): GDOfficerParticulars {
  const o = (raw || {}) as OfficerPartials;
  return {
    name: o.name || fallback.name,
    rank: o.rank || fallback.rank,
    beltNumber: o.beltNumber || fallback.beltNumber,
    pno: o.pno || fallback.pno,
    phone: o.phone,
    role: o.role,
  };
}

const FALLBACK_OFFICER: GDOfficerParticulars = {
  name: "SI Malkeet",
  rank: "Sub-Inspector",
  beltNumber: "512/KKR",
  pno: "08192841",
};

const FALLBACK_AUTHOR: GDOfficerParticulars = {
  name: "HC Devinder Kumar",
  rank: "Head Constable (MHC)",
  beltNumber: "889/KKR",
  pno: "05192834",
};

function stationSlugTag(policeStation?: string): string {
  const cleaned = (policeStation || "")
    .replace(/^PS\s+/i, "")
    .replace(/[^a-zA-Z0-9]+/g, "")
    .toUpperCase();
  return (cleaned.slice(0, 6) || "STN");
}

async function allocateUniqueGdNumber(
  key: string,
  seq: number,
  policeStation: string,
  ignoreRowId?: string
): Promise<string> {
  const plain = `GD-${key}-${String(seq).padStart(3, "0")}`;
  const conflict = await prisma.gDRecord.findFirst({
    where: {
      gdNumber: plain,
      ...(ignoreRowId ? { NOT: { id: ignoreRowId } } : {}),
    },
    select: { id: true },
  });
  if (!conflict) return plain;
  return `${plain}-${stationSlugTag(policeStation)}`;
}

async function getNextLockedSequence(
  gdDate: Date,
  policeStation: string = DEFAULT_STATION
): Promise<{ sequence: number; gdNumber: string }> {
  const count = await prisma.gDRecord.count({
    where: { isLocked: true, gdDate, policeStation },
  });
  const sequence = count + 1;
  const key = formatGDDateKey(gdDate);
  const gdNumber = await allocateUniqueGdNumber(key, sequence, policeStation);
  return { sequence, gdNumber };
}

// Renumber every LOCKED entry of ONE station's GD day in strict chronological order.
// Used when an entry is inserted BETWEEN existing ones (back-dated filing):
// all later entries of that police station shift automatically without colliding across stations.
async function resequenceDay(gdDate: Date, policeStation: string = DEFAULT_STATION): Promise<number> {
  const key = formatGDDateKey(gdDate);
  const rows = await prisma.gDRecord.findMany({
    where: { isLocked: true, gdDate, policeStation },
    orderBy: [{ entryDateTime: "asc" }, { id: "asc" }],
  });

  const targetNumbers: string[] = [];
  let changes = 0;
  for (let i = 0; i < rows.length; i++) {
    const seq = i + 1;
    const gdNumber = await allocateUniqueGdNumber(key, seq, policeStation, rows[i].id);
    targetNumbers.push(gdNumber);
    if (rows[i].sequencePerDay !== seq || rows[i].gdNumber !== gdNumber) changes++;
  }
  if (changes === 0) return 0;

  const stamp = Date.now().toString(36).slice(-6);
  await prisma.$transaction(async (tx) => {
    // Phase 1 — park every gdNumber on a temp unique value
    for (let i = 0; i < rows.length; i++) {
      await tx.gDRecord.update({
        where: { id: rows[i].id },
        data: { gdNumber: `GD-${key}-T${stamp}-${i}` },
      });
    }
    // Phase 2 — assign final chronological numbers
    for (let i = 0; i < rows.length; i++) {
      const seq = i + 1;
      await tx.gDRecord.update({
        where: { id: rows[i].id },
        data: {
          sequencePerDay: seq,
          gdNumber: targetNumbers[i],
        },
      });
    }
  });
  return changes;
}

// Resolve the officer-selected activity date/time (back-dating allowed).
// Falls back to the server clock when the form sends nothing.
function resolveEntryDateTime(body: Record<string, unknown>, allowFuture = false): Date {
  const dateStr = String(body.activityDate || "").trim();
  const timeStr = String(body.activityTime || "").trim();
  const now = new Date();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr) && /^\d{2}:\d{2}$/.test(timeStr)) {
    const dt = new Date(`${dateStr}T${timeStr}:00+05:30`);
    // Guard: locked entries can never be stamped in the future (drafts may use future dates/times)
    if (!allowFuture && dt.getTime() > now.getTime() + 5 * 60 * 1000) {
      throw new Error(
        "GD entry date/time cannot be in the future. Please pick the actual date & time of the activity."
      );
    }
    return dt;
  }
  return now;
}

// Creates a permanently locked register entry. The activity date/time may be
// back-dated by the officer; the GD number is computed by chronological
// position and later entries of the same day are renumbered automatically.
async function createLockedEntry(
  body: Record<string, unknown>,
  locations: MasterLocationReferences,
): Promise<{ record: GeneralDiaryRecord; resequenced: number }> {
  const now = new Date();
  const entryDateTime = resolveEntryDateTime(body);
  const gdDate = startOfDay(entryDateTime);
  const typeCode = String(body.typeCode || "OTHERS");
  const subject = String(body.subject || "").trim();
  if (!subject) throw new Error("Subject is required for a General Diary entry.");
  const narrative = cleanGdNarrative(String(body.narrative || ""));
  const entryForOfficer = buildOfficer(body.entryForOfficer, FALLBACK_OFFICER);
  const actualAuthor = buildOfficer(body.actualAuthor, FALLBACK_AUTHOR);
  const relatedRecords = (body.relatedRecords || {}) as GDRelatedRecords;
  if (body.caseType && !relatedRecords.caseType) relatedRecords.caseType = body.caseType as any;
  if (body.actsAndSections && !relatedRecords.actsAndSections) relatedRecords.actsAndSections = body.actsAndSections as any;
  if (body.actsAndSectionsList && !relatedRecords.actsAndSectionsList) relatedRecords.actsAndSectionsList = body.actsAndSectionsList as any;
  if (body.majorAct && !relatedRecords.majorAct) relatedRecords.majorAct = body.majorAct as any;
  if (Array.isArray(body.attachments)) {
    relatedRecords.attachments = body.attachments as any;
  }
  const source = String(body.source || "MANUAL_ENTRY");
  const typeDisplay = String(body.typeDisplay || typeCode);
  const typeDisplayHi = String(body.typeDisplayHi || typeDisplay);
  const category = String(body.category || "ROUTINE_ADMINISTRATION");
  const { policeStation, district } = locations.location({
    policeStation: String(body.policeStation || DEFAULT_STATION),
    district: String(body.district || DEFAULT_DISTRICT),
  }, "name");

  // Enforce policy: Automated GD entries must NEVER be auto-submitted as locked records.
  // They must route as suggestions so only human users can review and lock them.
  if (
    source === "SYSTEM_EVENT" ||
    source === "COMPLAINT_INTEGRATION" ||
    source === "FIR_INTEGRATION" ||
    actualAuthor.name === "System Automation" ||
    actualAuthor.pno === "00000000"
  ) {
    const suggestion = await createSystemSuggestion(body, locations);
    return { record: suggestion, resequenced: 0 };
  }

  const auditTrail: GDAuditLog[] = [
    {
      action: "CREATED",
      performedBy: actualAuthor.name,
      performedByPno: actualAuthor.pno,
      performedByRank: actualAuthor.rank,
      timestamp: now.toISOString(),
      auditId: generateAuditId("NEW"),
      remarks: "Entry recorded via Smart GD form",
    },
    {
      action: "VERIFIED",
      performedBy: actualAuthor.name,
      performedByPno: actualAuthor.pno,
      performedByRank: actualAuthor.rank,
      timestamp: now.toISOString(),
      auditId: generateAuditId("VER"),
      remarks: "Officer confirmed factual authenticity",
    },
  ];

  // Server-owned timestamp + atomic per-day numbering (with race retry)
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { sequence, gdNumber } = await getNextLockedSequence(gdDate, policeStation);
    const auditId = generateAuditId("V-LOCK");
    const trail: GDAuditLog[] = [
      ...auditTrail,
      {
        action: "LOCKED",
        performedBy: actualAuthor.name,
        performedByPno: actualAuthor.pno,
        performedByRank: actualAuthor.rank,
        timestamp: now.toISOString(),
        auditId,
        remarks: `Permanently locked as ${gdNumber} under PPR 22.48`,
      },
    ];
    try {
      const row = await prisma.gDRecord.create({
        data: {
          gdNumber,
          sequencePerDay: sequence,
          gdDate,
          entryDateTime, // officer-picked activity time (defaults to server clock)
          policeStation,
          district,
          typeCode,
          category,
          typeDisplay,
          typeDisplayHi,
          subject,
          narrative,
          entryForOfficerJson: JSON.stringify(entryForOfficer),
          actualAuthorJson: JSON.stringify(actualAuthor),
          status: "LOCKED",
          source,
          isLocked: true,
          isDraft: false,
          relatedRecordsJson: JSON.stringify(relatedRecords),
          auditTrailJson: JSON.stringify(trail),
          verificationAuditId: auditId,
          verifiedByJson: JSON.stringify(actualAuthor),
          verificationTimestamp: now,
        },
      });
      // Inserted between existing entries? Renumber the whole day so every
      // later entry shifts to its correct chronological GD number for this station.
      const resequenced = await resequenceDay(gdDate, policeStation);
      // Re-fetch: resequencing may have changed this row's final GD number
      const fresh = await prisma.gDRecord.findUnique({ where: { id: row.id } });
      return { record: mapRowToRecord(fresh ?? row, locations), resequenced };
    } catch (err) {
      lastError = err;
      // P2002 = unique constraint collision -> another entry took the number; retry
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Could not assign a unique GD number after multiple attempts.");
}

async function saveDraftEntry(body: Record<string, unknown>, locations: MasterLocationReferences): Promise<GeneralDiaryRecord> {
  const now = new Date();
  const typeCode = String(body.typeCode || "OTHERS");
  const subject = String(body.subject || "").trim();
  if (!subject) throw new Error("Please enter at least a Subject to save a draft.");
  const narrative = cleanGdNarrative(String(body.narrative || ""));
  const entryForOfficer = buildOfficer(body.entryForOfficer, FALLBACK_OFFICER);
  const actualAuthor = buildOfficer(body.actualAuthor, FALLBACK_AUTHOR);
  const existingId = body.id ? String(body.id) : undefined;

  // Officer-assigned activity date/time (back-dating allowed) — stored on the
  // draft so "Add to GD" later files it at exactly that moment.
  const hasActivity = /^\d{4}-\d{2}-\d{2}$/.test(String(body.activityDate || "").trim());
  const entryDateTime = hasActivity ? resolveEntryDateTime(body, true) : now;
  const draftGdDate = startOfDay(entryDateTime);

  if (existingId) {
    if (existingId.startsWith("sugg_")) {
      dismissSuggestionId(existingId);
    }
    const existing = await prisma.gDRecord.findUnique({ where: { id: existingId } });
    if (existing) {
      if (existing.isLocked) {
        throw new Error("Security Error: Locked GD entry cannot be edited under PPR 22.48.");
      }
      const trail = parseJson<GDAuditLog[]>(existing.auditTrailJson, []);
      trail.push({
        action: "EDITED",
        performedBy: actualAuthor.name,
        performedByPno: actualAuthor.pno,
        performedByRank: actualAuthor.rank,
        timestamp: now.toISOString(),
        auditId: generateAuditId("EDIT"),
        remarks: "Draft updated by officer",
      });
      const draftRel = parseJson<GDRelatedRecords>(existing.relatedRecordsJson, {});
      if (Array.isArray(body.attachments)) {
        draftRel.attachments = body.attachments as any;
      }
      const updated = await prisma.gDRecord.update({
        where: { id: existing.id },
        data: {
          typeCode,
          typeDisplay: String(body.typeDisplay || existing.typeDisplay),
          typeDisplayHi: String(body.typeDisplayHi || existing.typeDisplayHi),
          category: String(body.category || existing.category),
          subject,
          narrative,
          entryForOfficerJson: JSON.stringify(entryForOfficer),
          actualAuthorJson: JSON.stringify(actualAuthor),
          relatedRecordsJson: JSON.stringify(draftRel),
          auditTrailJson: JSON.stringify(trail),
          ...(hasActivity ? { entryDateTime, gdDate: draftGdDate } : {}),
        },
      });
      return mapRowToRecord(updated, locations);
    }
  }

  const newDraftRel = ((body.relatedRecords || {}) as GDRelatedRecords);
  if (Array.isArray(body.attachments)) {
    newDraftRel.attachments = body.attachments as any;
  }

  const row = await prisma.gDRecord.create({
    data: {
      gdNumber: `GD-DRAFT-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      sequencePerDay: 0,
      gdDate: draftGdDate,
      entryDateTime,
      ...locations.location({
        policeStation: String(body.policeStation || DEFAULT_STATION),
        district: String(body.district || DEFAULT_DISTRICT),
      }, "name"),
      typeCode,
      category: String(body.category || "ROUTINE_ADMINISTRATION"),
      typeDisplay: String(body.typeDisplay || typeCode),
      typeDisplayHi: String(body.typeDisplayHi || typeCode),
      subject,
      narrative,
      entryForOfficerJson: JSON.stringify(entryForOfficer),
      actualAuthorJson: JSON.stringify(actualAuthor),
      status: "DRAFT",
      source: "MANUAL_ENTRY",
      isLocked: false,
      isDraft: true,
      relatedRecordsJson: JSON.stringify(newDraftRel),
      auditTrailJson: JSON.stringify([
        {
          action: "CREATED",
          performedBy: actualAuthor.name,
          performedByPno: actualAuthor.pno,
          performedByRank: actualAuthor.rank,
          timestamp: now.toISOString(),
          auditId: generateAuditId("DRAFT"),
          remarks: "Saved as unofficial draft",
        } as GDAuditLog,
      ]),
    },
  });
  return mapRowToRecord(row, locations);
}

async function deleteDraftEntry(id: string): Promise<boolean> {
  await dismissSuggestionId(id);
  const existing = await prisma.gDRecord.findUnique({ where: { id } });
  if (!existing) return true;
  if (existing.isLocked) {
    throw new Error("Violation Error: Locked GD entry cannot be deleted. All entries are permanent under law.");
  }
  await prisma.gDRecord.delete({ where: { id } });
  return true;
}

async function verifyAndLockEntry(
  id: string,
  verifierRaw: unknown,
  locations: MasterLocationReferences,
  remarks?: string
): Promise<{ record: GeneralDiaryRecord; resequenced: number }> {
  const verifier = buildOfficer(verifierRaw, FALLBACK_AUTHOR);
  let existing = await prisma.gDRecord.findUnique({ where: { id } });
  if (!existing) {
    const sugg = (await getSmartVerifiedSuggestions()).find((s) => s.id === id);
    if (sugg) {
      await dismissSuggestionId(id);
      return await createLockedEntry({
        typeCode: sugg.typeCode,
        category: sugg.category,
        typeDisplay: sugg.typeDisplay,
        typeDisplayHi: sugg.typeDisplayHi,
        subject: sugg.subject,
        narrative: sugg.narrative,
        entryForOfficer: sugg.entryForOfficer,
        actualAuthor: verifier,
        policeStation: sugg.policeStation,
        district: sugg.district,
        activityDateTime: sugg.activityDateTime,
        relatedRecords: sugg.relatedRecords,
        source: sugg.source,
      }, locations);
    }
    throw new Error("GD entry not found.");
  }
  if (existing.isLocked) {
    throw new Error("Security Violation: This General Diary record is already LOCKED and immutable.");
  }

  const now = new Date();
  // Respect the draft's officer-assigned activity date/time (back-dating
  // supported) — the entry is filed at exactly that moment, and the whole
  // day is resequenced so later GD numbers shift automatically.
  const activity = existing.entryDateTime ? new Date(existing.entryDateTime) : now;
  const gdDate = startOfDay(activity);

  let lastError: unknown = null;
  const station = existing.policeStation || DEFAULT_STATION;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { sequence, gdNumber } = await getNextLockedSequence(gdDate, station);
    const auditId = generateAuditId("V-LOCK");
    const trail = parseJson<GDAuditLog[]>(existing.auditTrailJson, []);
    trail.push(
      {
        action: "VERIFIED",
        performedBy: verifier.name,
        performedByPno: verifier.pno,
        performedByRank: verifier.rank,
        timestamp: now.toISOString(),
        auditId: generateAuditId("VER"),
        remarks: remarks || "Human verification completed",
      },
      {
        action: "LOCKED",
        performedBy: verifier.name,
        performedByPno: verifier.pno,
        performedByRank: verifier.rank,
        timestamp: now.toISOString(),
        auditId,
        remarks: `Permanently locked as ${gdNumber} under PPR 22.48`,
      }
    );
    try {
      const updated = await prisma.gDRecord.update({
        where: { id: existing.id },
        data: {
          gdNumber,
          sequencePerDay: sequence,
          gdDate,
          entryDateTime: activity, // the officer-assigned activity moment
          status: "LOCKED",
          isLocked: true,
          isDraft: false,
          verificationAuditId: auditId,
          verifiedByJson: JSON.stringify(verifier),
          verificationTimestamp: now,
          auditTrailJson: JSON.stringify(trail),
        },
      });
      // Keep the locked day in strict chronological GD-number order
      const resequenced = await resequenceDay(gdDate, station);
      // Re-fetch: resequencing may have changed this row's final GD number
      const fresh = await prisma.gDRecord.findUnique({ where: { id: existing.id } });
      return { record: mapRowToRecord(fresh ?? updated, locations), resequenced };
    } catch (err) {
      lastError = err;
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Could not assign a unique GD number after multiple attempts.");
}

async function createSystemSuggestion(body: Record<string, unknown>, locations: MasterLocationReferences): Promise<GeneralDiaryRecord> {
  const now = new Date();
  const event = (body.event || body) as Record<string, unknown>;
  const officer = buildOfficer(event.officer, FALLBACK_OFFICER);
  const typeCodeMap: Record<string, string> = {
    COMPLAINT_REGISTERED: "CITIZEN_INFORMATION_TIP_RECEIVED",
    COMPLAINT_CLOSURE: "INVESTIGATION_REPORTS",
    PROGRESS_REPORT_DEMANDED: "INVESTIGATION_REPORTS",
    COMPLAINT_NCR: "NON_COGNIZABLE_REPORT",
    COMPLAINT_FIR_RECOMMENDED: "CRIMINAL_CASE",
    FIR_LODGED: "CRIMINAL_CASE",
    OFFICER_DISPATCHED: "DEPARTURE",
    MALKHANA_SEIZURE: "PROPERTY_SEIZURE",
    FIR_ARREST_MEMO: "ARREST_RE_ARREST_SURRENDER",
    FIR_CRIME_DETAILS: "INVESTIGATION_REPORTS",
    FIR_PROPERTY_SEIZURE: "PROPERTY_SEIZURE",
    FIR_ACT_SECTION_MODIFIED: "INVESTIGATION_REPORTS",
  };
  const eventType = String(event.eventType || "");
  const typeCode = String(event.typeCode || typeCodeMap[eventType] || "OTHERS");

  const defaultDisplayEn =
    eventType === "COMPLAINT_REGISTERED"
      ? "Citizen Information/Tip Received"
      : eventType === "COMPLAINT_CLOSURE" || eventType === "PROGRESS_REPORT_DEMANDED"
      ? "Investigation Reports"
      : eventType === "COMPLAINT_NCR"
      ? "Non-Cognizable Report"
      : eventType === "COMPLAINT_FIR_RECOMMENDED"
      ? "Cognizable Crime / FIR Recommendation"
      : eventType === "FIR_LODGED"
      ? "Criminal case"
      : eventType === "FIR_ARREST_MEMO"
      ? "Arrest/Re-Arrest/Surrender"
      : eventType === "FIR_CRIME_DETAILS"
      ? "Crime Details Inspection"
      : eventType === "FIR_PROPERTY_SEIZURE"
      ? "Property Seizure"
      : eventType === "FIR_ACT_SECTION_MODIFIED"
      ? "Modification of Acts & Sections (धाराओं में तरमीम)"
      : typeCode;
  const defaultDisplayHi =
    eventType === "COMPLAINT_REGISTERED"
      ? "प्राप्ति दरख्वास्त शिकायत (PPR 22.48)"
      : eventType === "COMPLAINT_CLOSURE"
      ? "जांच आख्या / निस्तारण शिकायत (PPR 22.48)"
      : eventType === "PROGRESS_REPORT_DEMANDED"
      ? "जांच आख्या / पर्यवेक्षी निर्देश (PPR 22.48)"
      : eventType === "COMPLAINT_NCR"
      ? "असंज्ञेय अपराध रपट (BNSS धारा 174)"
      : eventType === "COMPLAINT_FIR_RECOMMENDED"
      ? "संज्ञेय अपराध / FIR पंजीकरण अनुशंसा (BNSS धारा 173)"
      : eventType === "FIR_LODGED"
      ? "पंजीकरण मुकद्दमा / FIR (PPR 22.48)"
      : eventType === "FIR_ARREST_MEMO"
      ? "गिरफ्तारी / पुनः गिरफ्तारी / समर्पण (PPR 22.48)"
      : eventType === "FIR_CRIME_DETAILS"
      ? "अपराध विवरण प्रपत्र / मौका मुआयना (IIF-II)"
      : eventType === "FIR_PROPERTY_SEIZURE"
      ? "बरामदगी / जब्ती माल प्रपत्र (IIF-IV)"
      : eventType === "FIR_ACT_SECTION_MODIFIED"
      ? "हवाला तरमीम धाराएं / वैधानिक संशोधन (PPR 22.48)"
      : typeCode;

  const relatedRecords = ((event.relatedRecords || {}) as Record<string, unknown>);
  if (Array.isArray(event.attachments)) {
    relatedRecords.attachments = event.attachments;
  }

  const row = await prisma.gDRecord.create({
    data: {
      gdNumber: `GD-SUGG-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sequencePerDay: 0,
      gdDate: startOfDay(now),
      entryDateTime: now,
      ...locations.location({
        policeStation: String(body.policeStation || event.policeStation || DEFAULT_STATION),
        district: String(body.district || event.district || DEFAULT_DISTRICT),
      }, "name"),
      typeCode,
      category: String(
        event.category ||
          (eventType === "COMPLAINT_NCR"
            ? "COURT_DOCUMENTATION"
            : eventType === "COMPLAINT_REGISTERED" ||
              eventType === "COMPLAINT_CLOSURE" ||
              eventType === "COMPLAINT_FIR_RECOMMENDED" ||
              eventType.startsWith("FIR_")
            ? "INVESTIGATION_PROCESS"
            : "ROUTINE_ADMINISTRATION")
      ),
      typeDisplay: String(event.typeDisplay || defaultDisplayEn),
      typeDisplayHi: String(event.typeDisplayHi || defaultDisplayHi),
      subject: String(event.subject || "System Suggested Entry"),
      narrative: cleanGdNarrative(String(event.narrative || "")),
      entryForOfficerJson: JSON.stringify(officer),
      actualAuthorJson: JSON.stringify({
        name: "System Automation",
        rank: "Event Service",
        beltNumber: "SYS/AUTO",
        pno: "00000000",
      }),
      status: "SUGGESTED",
      source:
        eventType.startsWith("COMPLAINT_")
          ? "COMPLAINT_INTEGRATION"
          : eventType.startsWith("FIR_") ||
            eventType === "ARREST_RE_ARREST_SURRENDER" ||
            eventType === "PROPERTY_SEIZURE"
          ? "FIR_INTEGRATION"
          : "SYSTEM_EVENT",
      isLocked: false,
      isDraft: true,
      relatedRecordsJson: JSON.stringify(relatedRecords as GDRelatedRecords),
      auditTrailJson: JSON.stringify([
        {
          action: "SUGGESTED",
          performedBy: "CMS Event Engine",
          performedByPno: "SYS/AUTO",
          performedByRank: "Automated Integration",
          timestamp: now.toISOString(),
          auditId: generateAuditId("SYS"),
          remarks: `Auto-suggested from ${eventType || "system event"}`,
        } as GDAuditLog,
      ]),
    },
  });
  return mapRowToRecord(row, locations);
}

// ------------------------------------------------------------------
// GET — search / serverNow / byId
// ------------------------------------------------------------------
export async function GET(req: NextRequest) {
  const apiUser = await apiAccess(req); if (apiUser instanceof Response) return apiUser;

  try {
    const locations = await readMasterLocationReferences();
    const accessScope = locations.sessionScope(apiUser);
    const { searchParams } = new URL(req.url);
    const action = searchParams.get("action") || "SEARCH";

    // Server clock + next GD number (for the read-only new-entry form)
    if (action === "SERVER_NOW") {
      const now = new Date();
      const gdDate = startOfDay(now);
      const {sequence,gdNumber}=await getNextLockedSequence(gdDate, apiUser.stationName || DEFAULT_STATION);
      return NextResponse.json({
        success: true,
        data: {
          serverDateDisplay: formatGDDateDisplay(now),
          serverTimeDisplay: formatGDTimeDisplay24(now),
          serverTime12: formatGDTimeDisplay12(now),
          serverDateISO: formatGDDateKey(now),
          nextSequence: sequence,
          nextGdNumber: gdNumber,
        },
      });
    }

    // Single record by id or GD number (draft edit flow / direct lookup)
    if (action === "BY_ID") {
      const id = searchParams.get("id") || "";
      let row = id ? await prisma.gDRecord.findUnique({ where: { id } }) : null;
      if (!row && id) {
        row = await prisma.gDRecord.findFirst({ where: { gdNumber: id } });
      }
      if (!row && id) {
        const sugg = (await getSmartVerifiedSuggestions()).find((s) => s.id === id);
        if (sugg && scopeAllowed(accessScope, locations.location(sugg, "id"))) {
          return NextResponse.json({ success: true, record: sugg });
        }
      }
      if (row) {
        const isDraftParty = row.isDraft && (() => {
          try {
            const author = JSON.parse(row.actualAuthorJson || "{}");
            const entryFor = JSON.parse(row.entryForOfficerJson || "{}");
            return author.pno === apiUser.pno || entryFor.pno === apiUser.pno;
          } catch {
            return false;
          }
        })();
        if (!scopeAllowed(accessScope, locations.location(row, "id"))) {
          return forbidden();
        }
      }
      return NextResponse.json({ success: true, record: row ? mapRowToRecord(row, locations) : null });
    }

    // ---- Search / paginated register ----
    const filter = {
      gdNumber: (searchParams.get("gdNumber") || "").trim(),
      startDate: searchParams.get("startDate") || "",
      endDate: searchParams.get("endDate") || "",
      officerQuery: (searchParams.get("officer") || "").trim(),
      personName: (searchParams.get("person") || "").trim(),
      firNumber: (searchParams.get("fir") || "").trim(),
      complaintNumber: (searchParams.get("complaint") || "").trim(),
      vehicleNumber: (searchParams.get("vehicle") || "").trim(),
      typeCode: searchParams.get("type") || "",
      status: searchParams.get("status") || "",
      isLocked: searchParams.get("isLocked"),
      keyword: (searchParams.get("q") || "").trim(),
    };
    const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
    const pageSize = Math.max(1, parseInt(searchParams.get("pageSize") || "100") || 100);

    // Auto-purge unlocked suggestions and drafts whose 24-hour window has expired (PPR 22.48 compliance)
    await pruneExpiredSuggestionsAndDrafts();

    // Push user scope directly into SQLite `where` so search never scans unrelated stations' blobs
    const dbWhere: Prisma.GDRecordWhereInput = {};
    if (apiUser.role !== "SUPER_ADMIN") {
      if (["SP_DISTRICT", "DSP_SUBDIV", "ASP_HQ"].includes(apiUser.role) && apiUser.district) {
        dbWhere.district = apiUser.district;
      } else if (apiUser.stationName) {
        dbWhere.policeStation = apiUser.stationName;
      }
    }

    const rows = await prisma.gDRecord.findMany({
      where: dbWhere,
      orderBy: [{ entryDateTime: "desc" }, { sequencePerDay: "desc" }],
    });

    let list = rows
      .filter((row) => scopeAllowed(accessScope, locations.location(row, "id")))
      .map((row) => mapRowToRecord(row, locations))
      .filter((r) => !isGdRecordExpired(r));

    // Merge verified smart suggestions from live system state
    const verifiedSuggestions = await getSmartVerifiedSuggestions();
    const existingIds = new Set(list.map((r) => r.id));
    for (const sugg of verifiedSuggestions) {
      if (scopeAllowed(accessScope, locations.location(sugg, "id")) && !existingIds.has(sugg.id) && !isGdRecordExpired(sugg)) {
        list.push(sugg);
      }
    }

    const todayKey = formatGDDateKey(new Date());
    const targetDate = filter.startDate || todayKey;
    const registerCount = list.filter((r) => r.isLocked && (r._sortGdDate === targetDate || (!r._sortGdDate && String(r.activityDateTime || "").startsWith(targetDate)))).length;
    const suggestionsCount = list.filter((r) => r.status === "SUGGESTED" || r.status === "DRAFT").length;
    const counts = {
      todayCount: list.filter((r) => r.isLocked && r._sortGdDate === todayKey).length,
      lockedCount: list.filter((r) => r.status === "LOCKED").length,
      registerCount: registerCount > 0 ? registerCount : list.filter((r) => r.isLocked && r._sortGdDate === todayKey).length,
      suggestionsCount,
      verifiedCount: list.filter((r) => r.status === "VERIFIED").length,
      draftCount: list.filter((r) => r.status === "DRAFT").length,
      suggestedCount: list.filter((r) => r.status === "SUGGESTED").length,
    };

    // Tab scope filters (in-memory; register scale is small)
    if (filter.typeCode && filter.typeCode !== "ALL") {
      list = list.filter((r) => r.typeCode === filter.typeCode);
    }
    if (filter.status && filter.status !== "ALL") {
      // Support comma-separated statuses (e.g. "SUGGESTED,DRAFT" tab view)
      const statuses = filter.status
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (statuses.length > 0) {
        list = list.filter((r) => statuses.includes(r.status));
      }
    }
    if (filter.isLocked !== null && filter.isLocked !== undefined && filter.isLocked !== "") {
      const wantLocked = filter.isLocked === "true";
      list = list.filter((r) => r.isLocked === wantLocked);
    }
    // Date range — yyyy-mm-dd keys compare lexicographically
    if (filter.startDate && filter.status !== "SUGGESTED,DRAFT") {
      list = list.filter((r) => (r._sortGdDate || "") >= filter.startDate);
    }
    if (filter.endDate && filter.status !== "SUGGESTED,DRAFT") {
      list = list.filter((r) => (r._sortGdDate || "") <= filter.endDate);
    }

    // JS-level fine filters (case-insensitive across Hindi/English)
    if (filter.gdNumber) {
      const q = filter.gdNumber.toLowerCase();
      list = list.filter((r) => r.gdNumber.toLowerCase().includes(q));
    }
    const officerQuery = filter.officerQuery;
    if (officerQuery) {
      const q = officerQuery.toLowerCase();
      list = list.filter(
        (r) =>
          r.entryForOfficer.name.toLowerCase().includes(q) ||
          r.entryForOfficer.beltNumber.toLowerCase().includes(q) ||
          r.entryForOfficer.pno.toLowerCase().includes(q) ||
          r.actualAuthor.name.toLowerCase().includes(q) ||
          r.actualAuthor.pno.toLowerCase().includes(q)
      );
    }
    if (filter.personName) {
      const q = filter.personName.toLowerCase();
      list = list.filter((r) => (r.relatedRecords?.personName || "").toLowerCase().includes(q));
    }
    if (filter.firNumber) {
      const q = filter.firNumber.toLowerCase();
      list = list.filter((r) => (r.relatedRecords?.firNumber || "").toLowerCase().includes(q));
    }
    if (filter.complaintNumber) {
      const q = filter.complaintNumber.toLowerCase();
      list = list.filter((r) => (r.relatedRecords?.complaintNumber || "").toLowerCase().includes(q));
    }
    if (filter.vehicleNumber) {
      const q = filter.vehicleNumber.toLowerCase();
      list = list.filter((r) => (r.relatedRecords?.vehicleNumber || "").toLowerCase().includes(q));
    }
    if (filter.keyword) {
      const q = filter.keyword.toLowerCase();
      list = list.filter(
        (r) =>
          r.subject.toLowerCase().includes(q) ||
          r.narrative.toLowerCase().includes(q) ||
          r.gdNumber.toLowerCase().includes(q) ||
          r.typeDisplay.toLowerCase().includes(q) ||
          r.typeDisplayHi.includes(q) ||
          r.entryForOfficer.name.toLowerCase().includes(q) ||
          r.actualAuthor.name.toLowerCase().includes(q) ||
          (r.relatedRecords?.firNumber || "").toLowerCase().includes(q) ||
          (r.relatedRecords?.complaintNumber || "").toLowerCase().includes(q)
      );
    }

    // Pending suggestions & drafts first (newest first);
    // LOCKED register entries are ALWAYS in immutable GD-number order —
    // never reordered by creation time.
    list.sort((a, b) => {
      if (a.status === "SUGGESTED" && b.status !== "SUGGESTED") return -1;
      if (b.status === "SUGGESTED" && a.status !== "SUGGESTED") return 1;
      if (a.status === "DRAFT" && b.status !== "DRAFT") return -1;
      if (b.status === "DRAFT" && a.status !== "DRAFT") return 1;
      if (a.status !== "LOCKED" && b.status !== "LOCKED") {
        return (b._sortEntryMs || 0) - (a._sortEntryMs || 0);
      }
      const dayComp = (b._sortGdDate || "").localeCompare(a._sortGdDate || "");
      if (dayComp !== 0) return dayComp;
      return b.sequencePerDay - a.sequencePerDay;
    });

    const total = list.length;
    const totalPages = Math.ceil(total / pageSize) || 1;
    const startIndex = (page - 1) * pageSize;

    return NextResponse.json({
      success: true,
      data: {
        records: list.slice(startIndex, startIndex + pageSize),
        total,
        page,
        pageSize,
        totalPages,
        ...counts,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to fetch General Diary entries" },
      { status: 500 }
    );
  }
}

// ------------------------------------------------------------------
// POST — create locked entry / drafts / verify / suggestions
// ------------------------------------------------------------------
export async function POST(req: NextRequest) {
  const apiUser = await apiAccess(req); if (apiUser instanceof Response) return apiUser;

  try {
    const locations = await readMasterLocationReferences();
    const accessScope = locations.sessionScope(apiUser);
    const body = (await req.json()) as Record<string, unknown>;
    if (!['SHO','MHC_GD_INCHARGE', 'MM','SUPER_ADMIN','SP_DISTRICT','DSP_SUBDIV'].includes(apiUser.role)) return forbidden('GD writes require a diary or supervisory officer.');
    let previousOfficer: GDOfficerParticulars | null = null;
    let existingRecord: GDRecord | null = null;
    if (body.id) {
      const idStr = String(body.id);
      const existing = await prisma.gDRecord.findUnique({ where: { id: idStr } });
      if (existing) {
        if (!scopeAllowed(accessScope, locations.location(existing, "id"))) return forbidden();
        existingRecord = existing;
        previousOfficer = parseJson<GDOfficerParticulars | null>(existing.entryForOfficerJson, null);
      } else if (idStr.startsWith("sugg_")) {
        const sugg = (await getSmartVerifiedSuggestions()).find((s) => s.id === idStr);
        if (!sugg || !scopeAllowed(accessScope, locations.location(sugg, "id"))) return forbidden();
      } else {
        return forbidden();
      }
    }
    body.actualAuthor=officerDetails(apiUser);
    body.verifier=officerDetails(apiUser);
    body.policeStation=apiUser.stationName;
    body.district=apiUser.district;
    const action = String(body.action || "CREATE_LOCKED");

    if (action === "PRUNE_EXPIRED") {
      if (apiUser.role !== "SUPER_ADMIN") return forbidden();
      const pruned = await pruneExpiredSuggestionsAndDrafts();
      return NextResponse.json({ success: true, pruned });
    }

    if (action === "SYSTEM_EVENT_SUGGESTION") {
      const suggestion = await createSystemSuggestion(body, locations);
      return NextResponse.json({ success: true, suggestion });
    }

    if (action === "VERIFY_AND_LOCK") {
      const locked = await verifyAndLockEntry(
        String(body.id || ""),
        body.verifier,
        locations,
        body.remarks ? String(body.remarks) : undefined
      );
      return NextResponse.json({ success: true, record: locked.record });
    }

    if (action === "DELETE_DRAFT") {
      const draftId = String(body.id || "").trim();
      if (!draftId) {
        return NextResponse.json({ success: false, error: "Draft ID is required." }, { status: 400 });
      }
      const existingOwner = existingRecord
        ? {
            actualAuthor: parseJson<GDOfficerParticulars | null>(existingRecord.actualAuthorJson, null),
            auditTrail: parseJson<GDAuditLog[]>(existingRecord.auditTrailJson, []),
          }
        : null;
      if (!canCreateGdEntryRole(apiUser) && !isRecordCreator(apiUser, existingOwner)) {
        return forbidden("Only the SHO or the draft creator can delete a GD draft or suggestion.");
      }
      const ok = await deleteDraftEntry(draftId);
      return NextResponse.json({ success: ok });
    }

    if (action === "DELETE_ATTACHMENT") {
      const id = String(body.id || "");
      const attachmentId = String(body.attachmentId || "");
      if (!id || !attachmentId) {
        return NextResponse.json(
          { success: false, error: "Record ID and Attachment ID are required." },
          { status: 400 }
        );
      }
      const existing = await prisma.gDRecord.findUnique({ where: { id } });
      if (!existing) {
        return NextResponse.json({ success: false, error: "GD Record not found." }, { status: 404 });
      }
      if (existing.isLocked) {
        return NextResponse.json(
          { success: false, error: "Violation Error: Attachments of a locked GD entry cannot be deleted under PPR 22.48." },
          { status: 403 }
        );
      }
      const rel = parseJson<GDRelatedRecords>(existing.relatedRecordsJson, {});
      const list = Array.isArray(rel.attachments) ? rel.attachments : [];
      rel.attachments = list.filter((a) => a.id !== attachmentId);
      const updated = await prisma.gDRecord.update({
        where: { id },
        data: {
          relatedRecordsJson: JSON.stringify(rel),
        },
      });
      return NextResponse.json({ success: true, record: mapRowToRecord(updated, locations) });
    }

    const selected = body.entryForOfficer as Partial<GDOfficerParticulars> | undefined;
    const roster = await getActiveStationOfficers(apiUser.stationName, apiUser.district);
    const officer = roster.find(account => account.pno === selected?.pno &&
      (account.role === "SHO" || account.role === "ENQUIRY_OFFICER" || isMhcOrMmRole(account.role)));
    if (officer) {
      body.entryForOfficer = {
        name: officer.fullName, rank: officer.rankDisplay || officer.rank,
        pno: officer.pno, beltNumber: officer.beltNumber, role: officer.role,
      };
    } else if (previousOfficer && previousOfficer.pno === selected?.pno && previousOfficer.name === selected?.name) {
      body.entryForOfficer = previousOfficer;
    } else {
      return forbidden("Select an active officer from this station.");
    }
    const author = roster.find(account => account.id === apiUser.id);
    if (author) body.actualAuthor = {
      name: author.fullName, rank: author.rankDisplay || author.rank,
      pno: author.pno, beltNumber: author.beltNumber, role: author.role,
    };

    if (action === "SAVE_DRAFT") {
      const draft = await saveDraftEntry(body, locations);
      return NextResponse.json({ success: true, draft });
    }

    // Default: permanent register entry — back-dated date/time supported,
    // later entries of the same day renumber automatically
    const result = await createLockedEntry(body, locations);
    return NextResponse.json({
      success: true,
      record: result.record,
      resequenced: result.resequenced,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to process General Diary request" },
      { status: 500 }
    );
  }
}

/**
 * Creator edit for a General Diary entry (locked entries included).
 *
 * The officer who entered the record can correct every content field and the
 * activity date/time at any time; the Developer Admin keeps the same override
 * with a 24-hour backup. Editing a locked entry never removes its legal record:
 * the change is appended as an `EDITED` audit event and the original CREATED /
 * VERIFIED / LOCKED events stay intact. When the activity date/time changes the
 * affected day(s) are re-sequenced so GD numbers stay in chronological order.
 */
export async function PATCH(req: NextRequest) {
  const apiUser = await apiAccess(req);
  if (apiUser instanceof Response) return apiUser;
  try {
    const locations = await readMasterLocationReferences();
    const accessScope = locations.sessionScope(apiUser);
    const body = (await req.json()) as Record<string, unknown>;
    const id = String(body.id || "");
    if (!id) return NextResponse.json({ success: false, error: "id is required." }, { status: 400 });

    const existing = await prisma.gDRecord.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ success: false, error: "GD entry not found." }, { status: 404 });

    const devAdmin = isDeveloperAdmin(apiUser);
    const ownershipRecord = mapRowToRecord(existing, locations);
    if (!canEditGdRecord(apiUser, ownershipRecord)) {
      return forbidden("Only the officer who entered this General Diary entry can edit it.");
    }
    if (!devAdmin && !scopeAllowed(accessScope, locations.location(existing, "id"))) return forbidden();

    const now = new Date();
    const patch: Record<string, unknown> = {};
    const changed: string[] = [];
    const text = (key: string) => (typeof body[key] === "string" ? String(body[key]).trim() : undefined);

    const subject = text("subject");
    if (subject !== undefined) {
      if (!subject) return NextResponse.json({ success: false, error: "Subject is required for a General Diary entry." }, { status: 400 });
      if (subject !== existing.subject) changed.push("subject");
      patch.subject = subject;
    }
    const narrative = text("narrative");
    if (narrative !== undefined) {
      patch.narrative = cleanGdNarrative(narrative);
      if (patch.narrative !== existing.narrative) changed.push("narrative");
    }
    for (const key of ["typeCode", "typeDisplay", "typeDisplayHi", "category"] as const) {
      const value = text(key);
      if (value !== undefined) {
        patch[key] = value;
        if (value !== existing[key]) changed.push(key);
      }
    }

    // Officer particulars: the modal sends `officerName`; API callers can send
    // the full objects.
    const officerName = text("officerName");
    if (officerName !== undefined) {
      if (!officerName) return NextResponse.json({ success: false, error: "Officer name cannot be empty." }, { status: 400 });
      const originalAuthor = parseJson<GDOfficerParticulars>(existing.actualAuthorJson, FALLBACK_AUTHOR);
      const originalEntryFor = parseJson<GDOfficerParticulars>(existing.entryForOfficerJson, FALLBACK_OFFICER);
      patch.actualAuthorJson = JSON.stringify({ ...originalAuthor, name: officerName });
      patch.entryForOfficerJson = JSON.stringify({ ...originalEntryFor, name: officerName });
      changed.push("officer");
    }
    if (body.actualAuthor && typeof body.actualAuthor === "object") {
      const previous = parseJson<GDOfficerParticulars>(existing.actualAuthorJson, FALLBACK_AUTHOR);
      const nextAuthor = buildOfficer(body.actualAuthor, previous);
      patch.actualAuthorJson = JSON.stringify(nextAuthor);
      if (JSON.stringify(nextAuthor) !== JSON.stringify(previous)) changed.push("actualAuthor");
    }
    if (body.entryForOfficer && typeof body.entryForOfficer === "object") {
      const previous = parseJson<GDOfficerParticulars>(existing.entryForOfficerJson, FALLBACK_OFFICER);
      const nextOfficer = buildOfficer(body.entryForOfficer, previous);
      patch.entryForOfficerJson = JSON.stringify(nextOfficer);
      if (JSON.stringify(nextOfficer) !== JSON.stringify(previous)) changed.push("entryForOfficer");
    }

    // Related records (case links, acts, attachments, ...) — merge, never wipe
    // fields the caller did not send.
    const related = parseJson<GDRelatedRecords>(existing.relatedRecordsJson, {});
    let relatedChanged = false;
    if (body.relatedRecords && typeof body.relatedRecords === "object") {
      Object.assign(related, body.relatedRecords as Record<string, unknown>);
      relatedChanged = true;
    }
    if (Array.isArray(body.attachments)) {
      related.attachments = body.attachments as any;
      relatedChanged = true;
    }
    for (const key of ["caseType", "actsAndSections", "actsAndSectionsList", "majorAct"] as const) {
      if (body[key] !== undefined) {
        (related as Record<string, unknown>)[key] = body[key];
        relatedChanged = true;
      }
    }
    if (relatedChanged) {
      patch.relatedRecordsJson = JSON.stringify(related);
      changed.push("relatedRecords");
    }

    // Activity date/time (back-dating allowed; future rejected). Accepts
    // `entryDateTime` (datetime-local/ISO) or the form's activityDate+activityTime.
    let newEntryDateTime: Date | undefined;
    if (typeof body.entryDateTime === "string" && body.entryDateTime.trim()) {
      const rawDt = body.entryDateTime.trim();
      const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(rawDt);
      const isoWithTz = hasTz ? rawDt : `${rawDt.length === 16 ? `${rawDt}:00` : rawDt}+05:30`;
      const parsed = new Date(isoWithTz);
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json({ success: false, error: "Invalid activity date/time." }, { status: 400 });
      }
      newEntryDateTime = parsed;
    } else if (body.activityDate || body.activityTime) {
      newEntryDateTime = resolveEntryDateTime(body);
    }
    if (newEntryDateTime) {
      if (newEntryDateTime.getTime() > now.getTime() + 5 * 60 * 1000) {
        return NextResponse.json(
          { success: false, error: "GD entry date/time cannot be in the future." },
          { status: 400 },
        );
      }
      const previousMs = new Date(existing.entryDateTime).getTime();
      if (newEntryDateTime.getTime() !== previousMs) {
        patch.entryDateTime = newEntryDateTime;
        patch.gdDate = startOfDay(newEntryDateTime);
        changed.push("entryDateTime");
      }
    }

    if (!changed.length && !Object.keys(patch).length) {
      return NextResponse.json({ success: false, error: "Nothing to update." }, { status: 400 });
    }

    // Developer Admin keeps the 24-hour backup next to its audit log.
    if (devAdmin) {
      const backupDir = path.join(process.cwd(), "prisma", "backup", "dev-admin", "GDRecord");
      await fs.mkdir(backupDir, { recursive: true });
      await fs.writeFile(
        path.join(backupDir, `${id.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`),
        JSON.stringify({ at: Date.now(), row: existing }),
        "utf8",
      );
      await fs.appendFile(
        path.join(process.cwd(), "prisma", "backup", "dev-admin", "audit.log"),
        JSON.stringify({ at: now.toISOString(), action: "edit-gd-entry", table: "GDRecord", id, fields: changed, by: apiUser.id }) + "\n",
        "utf8",
      );
    }

    const trail = parseJson<GDAuditLog[]>(existing.auditTrailJson, []);
    const reason = text("reason");
    trail.push({
      action: "EDITED",
      performedBy: apiUser.name,
      performedByPno: apiUser.pno,
      performedByRank: apiUser.rankDisplay || apiUser.role || "",
      timestamp: now.toISOString(),
      auditId: generateAuditId("EDIT"),
      remarks: `Edited by ${devAdmin ? "Developer Admin" : "record creator"}: ${changed.join(", ") || "content"}${
        reason ? ` — ${reason}` : ""
      }`,
    });
    patch.auditTrailJson = JSON.stringify(trail);

    const updated = await prisma.gDRecord.update({ where: { id }, data: patch });

    let resequenced = 0;
    const dateTimeChanged = changed.includes("entryDateTime");
    if (dateTimeChanged && newEntryDateTime) {
      const newDay = startOfDay(newEntryDateTime);
      resequenced += await resequenceDay(newDay, existing.policeStation);
      if (newDay.getTime() !== new Date(existing.gdDate).getTime()) {
        resequenced += await resequenceDay(existing.gdDate, existing.policeStation);
      }
      const fresh = await prisma.gDRecord.findUnique({ where: { id } });
      return NextResponse.json({
        success: true,
        record: mapRowToRecord(fresh ?? updated, locations),
        resequenced,
      });
    }

    return NextResponse.json({ success: true, record: mapRowToRecord(updated, locations), resequenced });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to update General Diary entry" },
      { status: 500 },
    );
  }
}
