import { caseStoreFreshVersion, caseStoreVersion, readCaseRecords, readCaseRecordsByIds, usesPostgresStore, withCaseRecordTransaction, writeCaseRecords, writeCaseRecordSubset } from "@/lib/runtimeJsonStore";
import type { Prisma } from "@prisma/client";
import { readMasterLocationReferences } from "@/services/masterLocationReferences";
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { FIRItem, UserSession } from '@/types';
import { canManageLegacyChallan, canRegisterFir, firSequenceNumber, firYearOf, isFirVisibleToUser, resolveNewFirNumber, stationMatches } from '@/lib/firIntegrity';
import { isZeroFirRecord, nextZeroFirNumber } from '@/lib/zeroFir';
import { dedupeFirRecords } from '@/lib/firDuplicates';
import { officerAssignmentMatches, type AssignmentReleaseMeta, type AssignmentReleaseResult } from '@/lib/officerAssignment';
import { isDeepStrictEqual } from 'node:util';
import { canFillIifForms } from '@/lib/recordOwnership';

const file=()=>process.env.CMS_FIR_STORE_PATH || path.join(process.cwd(),'prisma','firs-store.json');
const sameJsonValue = (left: unknown, right: unknown) =>
  isDeepStrictEqual(
    left === undefined ? null : JSON.parse(JSON.stringify(left)),
    right === undefined ? null : JSON.parse(JSON.stringify(right))
);
// IIF forms have no order/prerequisite, but only the FIR creator, the assigned
// Investigating Officer, or the Developer Admin may fill/edit them.
const isIifDocument = (doc: any): boolean => {
  if (!doc || typeof doc !== 'object') return false;
  const category = String(doc.category || '').toUpperCase();
  const type = String(doc.documentType || '').toUpperCase();
  const id = String(doc.id || '');
  const title = String(doc.title || '').toLowerCase();
  return (
    type === 'IIF_III' || type === 'IIF_IV' ||
    category === 'CMS_IIF2' || category === 'CMS_IIF3' || category === 'CMS_IIF4' ||
    category === 'SEIZURE_MEMO' ||
    id.startsWith('doc-crime-detail-') ||
    Boolean(doc.arrestFormData) ||
    title.startsWith('crime detail form (iif-ii)')
  );
};
const iifDocumentsChanged = (oldDocs: any, nextDocs: any): boolean => {
  const previous = Array.isArray(oldDocs) ? oldDocs : [];
  const incoming = Array.isArray(nextDocs) ? nextDocs : [];
  const previousById = new Map(previous.map((doc: any) => [doc?.id, doc]));
  const incomingById = new Map(incoming.map((doc: any) => [doc?.id, doc]));
  for (const [id, doc] of incomingById) {
    const before = previousById.get(id);
    if (!before) {
      if (isIifDocument(doc)) return true;
      continue;
    }
    if (!sameJsonValue(before, doc) && (isIifDocument(before) || isIifDocument(doc))) return true;
  }
  for (const [id, doc] of previousById) {
    if (!incomingById.has(id) && isIifDocument(doc)) return true;
  }
  return false;
};
const iifContentChanged = (old: FIRItem, next: FIRItem): boolean => {
  const oldRecord = old as unknown as Record<string, unknown>;
  const nextRecord = next as unknown as Record<string, unknown>;
  for (const key of ['crimeDetailsData', 'seizureFormData', 'propertiesList']) {
    if (!sameJsonValue(oldRecord[key] ?? null, nextRecord[key] ?? null)) return true;
  }
  return iifDocumentsChanged(oldRecord.documents, nextRecord.documents);
};
export class FirRepositoryConflict extends Error {}
export class FirRepositoryAccessError extends Error {}
const recordSchema=z.object({id:z.string().min(1).max(200),firNumber:z.string().min(1).max(100),firYear:z.number().int().min(1900).max(2200),firDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value,'Invalid FIR date'),policeStation:z.string().min(1),district:z.string().min(1),status:z.string().min(1),complainantName:z.string(),createdAt:z.string().optional(),challanRecords:z.array(z.object({id:z.string().min(1),submittedToCourt:z.boolean().optional()}).passthrough()).max(10000).optional(),accusedList:z.array(z.object({id:z.string().optional(),name:z.string()}).passthrough()).max(1000).optional(),documents:z.array(z.object({id:z.string(),title:z.string(),fileName:z.string(),uploadedBy:z.string(),uploadedAt:z.string()}).passthrough()).max(5000).optional(),caseDiaries:z.array(z.object({id:z.string(),officer:z.string(),summary:z.string(),details:z.string()}).passthrough()).max(10000).optional(),reports:z.array(z.object({id:z.string(),title:z.string()}).passthrough()).max(5000).optional(),auditTrail:z.array(z.object({id:z.string(),action:z.string(),timestamp:z.string()}).passthrough()).max(10000).optional()}).passthrough();
const changesSchema=z.array(z.object({record:recordSchema,expectedVersion:z.number().int().nonnegative(),preserveNumber:z.boolean().optional()})).min(1).max(500);
// PPR 22.48/22.49: the Station House Officer assigns the Investigating Officer.
// Enforced on the server as well, so a stale tab or a direct API call cannot
// assign one on the SHO's behalf. Superiors keep their review powers, MHC keeps
// intake — neither can allocate an IO.
const IO_ASSIGNMENT_FIELDS = ['assignedIoId','assignedIoPno','assignedIoName','assignedIoRank','assignedIoBeltNumber','assignedIoPhone','assignedAt'] as const;
function isShoActor(user: UserSession): boolean {
  return user.role === 'SHO' || user.id === 'usr_sho_1';
}

// The chandinibagh/part-b importers write firYear as a string ("2026") straight
// into the store, so every numeric comparison (year vs firDate, next-number
// allocation, duplicate detection) failed for those 4,000+ records. Coerce on
// read: the whole app then sees a number, and the next save persists it.
function canonicalFirYear(record: FIRItem): FIRItem {
  const direct = Number(record.firYear);
  if (Number.isInteger(direct) && direct >= 1900 && direct <= 2200) {
    return record.firYear === direct ? record : { ...record, firYear: direct };
  }
  const fromNumber = /\/(\d{4})\s*$/.exec(String(record.firNumber || ''));
  const fromDate = /^(\d{4})-\d{2}-\d{2}/.exec(String(record.firDate || ''));
  const fallback = Number(fromNumber?.[1] || fromDate?.[1]);
  return Number.isInteger(fallback) && fallback >= 1900 && fallback <= 2200 ? { ...record, firYear: fallback } : record;
}

// The same importers write firDate as DD/MM/YYYY, which every date filter, the
// registration schema and the pending-days maths read as invalid. Convert the
// Indian form to ISO on read, so one imported row cannot break its own case.
function canonicalFirDate(record: FIRItem): FIRItem {
  const raw = String(record.firDate || '').trim();
  const indian = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(raw);
  if (!indian) return record;
  const [day, month, year] = [Number(indian[1]), Number(indian[2]), Number(indian[3])];
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return record;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return record;
  return { ...record, firDate: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
}

function canonicalFirRecord(record: FIRItem): FIRItem {
  return canonicalFirYear(canonicalFirDate(record));
}

export async function readFirRecords(db?: Prisma.TransactionClient):Promise<FIRItem[]> {
  // This mutable runtime store is provisioned/backed up separately, never bundled as source.
  try{
    const data=await readCaseRecords<FIRItem>('firs',file(),db);
    if(!Array.isArray(data))throw new Error('Invalid FIR store.');
    const locations = await readMasterLocationReferences(db);
    const mapped = data.map(record => canonicalFirRecord(locations.caseRecord(record, 'name')));
    // One physical register row per number: a duplicate import must never show up
    // twice in Part A/Part B or inflate counts. The losing row is only hidden from
    // readers; the Dev Admin register tools still list it by id.
    const { records, removed } = dedupeFirRecords(mapped);
    if (removed.length) {
      console.warn(`FIR register: hid ${removed.length} duplicate FIR number row(s): ${removed.map(record => `${record.firNumber} (${record.id})`).join(", ")}`);
    }
    return records;
  }
  catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return [];throw error;}
}

// Read-only consumers (list APIs) share one copy of the full register per store
// version instead of re-reading 4,000+ jsonb payloads on every request.
let firReadCache: { version: number; records: FIRItem[] } | null = null;
export async function readFirRecordsCached():Promise<FIRItem[]> { // cached read (v6)
  const version = await caseStoreFreshVersion('firs');
  if (firReadCache && firReadCache.version === version) return firReadCache.records;
  const records = await readFirRecords();
  firReadCache = { version, records };
  return records;
}
export async function readFirRecordById(id: string): Promise<FIRItem | null> {
  const version = await caseStoreFreshVersion('firs');
  if (firReadCache && firReadCache.version === version) {
    return firReadCache.records.find(r => r.id === id || r.firNumber === id) ?? null;
  }
  const rows = await readCaseRecordsByIds<FIRItem>('firs', [id], file());
  if (rows.length) {
    const locations = await readMasterLocationReferences();
    return canonicalFirRecord(locations.caseRecord(rows[0], 'name'));
  }
  const all = await readFirRecordsCached();
  return all.find(r => r.id === id || r.firNumber === id) ?? null;
}
function patchFirReadCache(updated: FIRItem[]) {
  if (!firReadCache || !updated.length) return;
  const byId = new Map(updated.map(r => [r.id, r]));
  const next = firReadCache.records.map(r => byId.get(r.id) ?? r);
  const existingIds = new Set(firReadCache.records.map(r => r.id));
  for (const r of updated) {
    if (!existingIds.has(r.id)) next.push(r);
  }
  firReadCache = { version: caseStoreVersion('firs'), records: next };
  firSourceIndexCache = null;
}
export type FirSourceComplaintEntry = { sourceComplaintId: string; firNumber: string; policeStation: string; district: string };
let firSourceIndexCache: { version: number; entries: FirSourceComplaintEntry[] } | null = null;
export async function readFirSourceComplaintIndex(): Promise<FirSourceComplaintEntry[]> {
  const version = await caseStoreFreshVersion('firs');
  if (firSourceIndexCache && firSourceIndexCache.version === version) return firSourceIndexCache.entries;
  if (firReadCache && firReadCache.version === version) {
    const entries = firReadCache.records
      .filter(f => Boolean(f.sourceComplaintId))
      .map(f => ({ sourceComplaintId: f.sourceComplaintId as string, firNumber: f.firNumber, policeStation: f.policeStation, district: f.district }));
    firSourceIndexCache = { version, entries };
    return entries;
  }
  if (!usesPostgresStore()) {
    const records = await readFirRecordsCached();
    const entries = records
      .filter(f => Boolean(f.sourceComplaintId))
      .map(f => ({ sourceComplaintId: f.sourceComplaintId as string, firNumber: f.firNumber, policeStation: f.policeStation, district: f.district }));
    firSourceIndexCache = { version, entries };
    return entries;
  }
  const locations = await readMasterLocationReferences();
  const { prisma } = await import("@/lib/prisma");
  const rows = await prisma.$queryRaw<{ sourceComplaintId: string; firNumber: string; policeStation: string; district: string }[]>`
    SELECT payload->>'sourceComplaintId' AS "sourceComplaintId",
           COALESCE(payload->>'firNumber','') AS "firNumber",
           COALESCE(payload->>'policeStation','') AS "policeStation",
           COALESCE(payload->>'district','') AS "district"
    FROM "FirRecord"
    WHERE payload ? 'sourceComplaintId' AND COALESCE(payload->>'sourceComplaintId', '') <> ''`;
  const entries = rows.map(r => {
    const loc = locations.location({ policeStation: r.policeStation, district: r.district }, 'name');
    return { sourceComplaintId: r.sourceComplaintId, firNumber: r.firNumber, policeStation: loc.policeStation, district: loc.district };
  });
  firSourceIndexCache = { version, entries };
  return entries;
}
export async function findLinkedFirForComplaint(
  complaintId: string,
  policeStation: string,
  district: string,
  db?: Prisma.TransactionClient,
): Promise<FirSourceComplaintEntry | undefined> {
  if (!usesPostgresStore() || !db) {
    const entries = await readFirSourceComplaintIndex();
    return entries.find(f => f.sourceComplaintId === complaintId && f.policeStation === policeStation && f.district === district);
  }
  const locations = await readMasterLocationReferences(db);
  const rows = await db.$queryRaw<{ sourceComplaintId: string; firNumber: string; policeStation: string; district: string }[]>`
    SELECT payload->>'sourceComplaintId' AS "sourceComplaintId",
           COALESCE(payload->>'firNumber','') AS "firNumber",
           COALESCE(payload->>'policeStation','') AS "policeStation",
           COALESCE(payload->>'district','') AS "district"
    FROM "FirRecord"
    WHERE payload->>'sourceComplaintId' = ${complaintId}`;
  return rows
    .map(r => {
      const loc = locations.location({ policeStation: r.policeStation, district: r.district }, 'name');
      return { sourceComplaintId: r.sourceComplaintId, firNumber: r.firNumber, policeStation: loc.policeStation, district: loc.district };
    })
    .find(f => f.policeStation === policeStation && f.district === district);
}
async function withFirSubsetLock<T>(update: (db?: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  const target = file();
  if (usesPostgresStore()) return withCaseRecordTransaction('firs', db => update(db));
  await fs.mkdir(path.dirname(target), { recursive: true });
  let lock;
  for (let i = 0; i < 100; i++) { try { lock = await fs.open(target + '.lock', 'wx'); break; } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; await new Promise(resolve => setTimeout(resolve, 25)); } }
  if (!lock) throw new FirRepositoryConflict('Another FIR save is in progress. Retry.');
  try { return await update(); } finally { await lock.close(); await fs.unlink(target + '.lock'); }
}
async function withFirStore<T>(update: (records: FIRItem[]) => T, officerId?: string): Promise<T> {
  const target=file();
  const save = async (db?: Prisma.TransactionClient) => {
    const records = await readFirRecords(db);
    const result = update(records);
    const locations = await readMasterLocationReferences(db);
    await writeCaseRecords('firs', target, records.map(record => locations.caseRecord(record, 'id')), db, officerId);
    return result;
  };
  // The FIR register is rewritten whole on every save (~25 MB / 4,000+ records),
  // which regularly takes >10 s. The old 15 s transaction budget timed out as a
  // generic 503, so document uploads and FIR edits silently failed.
  if (usesPostgresStore()) return withCaseRecordTransaction('firs', save, 60000);
  await fs.mkdir(path.dirname(target),{recursive:true});
  let lock;
  for(let i=0;i<100;i++){try{lock=await fs.open(target+'.lock','wx');break;}catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;await new Promise(resolve=>setTimeout(resolve,25));}}
  if(!lock)throw new FirRepositoryConflict('Another FIR save is in progress. Retry.');
  try{return await save();}finally{await lock.close();await fs.unlink(target+'.lock');}
}
export async function updateFirTransfer(id: string, update: (record: FIRItem) => FIRItem) {
  const updated = await withFirSubsetLock(async db => {
    const existing = await readCaseRecordsByIds<FIRItem>('firs', [id], file(), db);
    if (!existing.length) return null;
    const locations = await readMasterLocationReferences(db);
    const current = canonicalFirRecord(locations.caseRecord(existing[0], 'name'));
    const next = { ...update(current), persistenceVersion: (current.persistenceVersion || 0) + 1 };
    await writeCaseRecordSubset('firs', file(), [locations.caseRecord(next, 'id')], db);
    return next;
  });
  if (updated) patchFirReadCache([updated]);
  return updated;
}

// FIRs whose investigation is finished (chargesheet filed, closure, untraced,
// court quash…) are never touched by the release sweep.
const RELEASED_TERMINAL_FIR_STATUS = /CHARGESHEET|CLOSED|CLOSURE|CANCELLED|UNTRACED|DISPOSED|QUASHED/;

// Releases every FIR still assigned to an officer who left the station. The FIR
// stays in its station register and returns to the "Pending SHO Assignment"
// state; the audit trail records the automatic release.
function firNeedsIoRelease(record: FIRItem, officer: { id?: string; pno?: string; fullName?: string }): boolean {
  if (!officerAssignmentMatches(officer, { id: record.assignedIoId, pno: record.assignedIoPno, name: record.assignedIoName })) return false;
  const statusKey = (record.status || '').toUpperCase();
  const trackingKey = ((record as unknown as { trackingState?: string }).trackingState || '').toUpperCase();
  if (trackingKey === 'COMPLETED' || RELEASED_TERMINAL_FIR_STATUS.test(statusKey)) return false;
  return true;
}

export async function releaseIoAssignments(
  officer: { id?: string; pno?: string; fullName?: string },
  meta: AssignmentReleaseMeta,
): Promise<AssignmentReleaseResult> {
  // Read-only pre-check: skip the store write entirely when nothing matches.
  const candidates = (await readFirRecords()).filter(record => firNeedsIoRelease(record, officer));
  if (!candidates.length) return { released: 0, references: [] };
  return withFirStore(records => {
    const released: string[] = [];
    const nowIso = new Date().toISOString();
    for (let index = 0; index < records.length; index++) {
      const record = records[index];
      if (!firNeedsIoRelease(record, officer)) continue;
      const auditEntry = {
        id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        firId: record.id,
        timestamp: nowIso,
        action: 'IO_TRANSFERRED',
        officerName: meta.performedBy,
        role: meta.performedByRole,
        details: `${meta.reason}${meta.transferredTo ? ` New posting: ${meta.transferredTo}.` : ''} IO assignment released; the FIR awaits SHO assignment.`,
      };
      records[index] = {
        ...record,
        assignedIoId: undefined,
        assignedIoPno: undefined,
        assignedIoName: undefined,
        assignedIoRank: undefined,
        assignedIoBeltNumber: undefined,
        assignedIoPhone: undefined,
        assignedAt: undefined,
        assignedDirections: undefined,
        timeline: [{
          id: auditEntry.id,
          firId: record.id,
          date: nowIso,
          title: 'Assigned IO released — officer transferred',
          description: `${meta.reason}${meta.transferredTo ? ` New posting: ${meta.transferredTo}.` : ''}`,
          actor: meta.performedBy,
          stage: 'ASSIGNMENT',
        }, ...(record.timeline || [])],
        auditTrail: [...(record.auditTrail || []), auditEntry],
        persistenceVersion: (record.persistenceVersion || 0) + 1,
      };
      released.push(record.firNumber);
    }
    return { released: released.length, references: released };
  });
}
export async function saveFirRecords(input:unknown,user:UserSession, source?: 'final-report'):Promise<FIRItem[]> {
  // Older clients and browser-backup imports still send the importer's shapes
  // (DD/MM/YYYY date, string year). Accept them by normalising first, otherwise
  // the whole batch is rejected and the officer cannot even save the record.
  const normalized=Array.isArray(input)
    ? input.map(change=>{
        const entry=change as Record<string,unknown>|null;
        const record=entry?.record;
        return entry&&record&&typeof record==='object'?{...entry,record:canonicalFirRecord(record as FIRItem)}:change;
      })
    : input;
  const changes=changesSchema.parse(normalized);
  const saved = await withFirSubsetLock(async db => {
    const target=file();
    const ids=changes.map(c=>c.record.id);
    if(new Set(ids).size!==changes.length)throw new FirRepositoryConflict('Duplicate FIR identifiers.');
    const locations = await readMasterLocationReferences(db);
    const existingRows = await readCaseRecordsByIds<FIRItem>('firs', ids, target, db);
    const oldById = new Map(existingRows.map(r => [r.id, canonicalFirRecord(locations.caseRecord(r, 'name'))]));
    const hasCreates = changes.some(c => !oldById.has(c.record.id));
    let allForCreate: FIRItem[] | null = null;
    const yearNumberPeers = new Map<number, { firNumber: string; firYear: number; firDate: string; policeStation: string; district: string }[]>();
    if (hasCreates && !db) {
      allForCreate = await readFirRecords();
    }
    const savedBatch:FIRItem[]=[];
    const toWrite:FIRItem[]=[];
    for(const change of changes){
      const rawProposed=change.record as unknown as FIRItem & { _isSummary?: boolean };
      const wasSummary = Boolean(rawProposed._isSummary);
      const { _isSummary: _dropSummary, ...cleanProposed } = rawProposed;
      const proposed = cleanProposed as FIRItem;
      const old=oldById.get(proposed.id);
      if (wasSummary && old) {
        const proposedExtra = proposed as FIRItem & Record<string, unknown>;
        const oldExtra = old as FIRItem & Record<string, unknown>;
        if (proposedExtra.firContents === undefined && oldExtra.firContents !== undefined) proposedExtra.firContents = oldExtra.firContents;
        if (proposedExtra.contentsOfFir === undefined && oldExtra.contentsOfFir !== undefined) proposedExtra.contentsOfFir = oldExtra.contentsOfFir;
        if (proposed.firContentText === undefined) proposed.firContentText = old.firContentText;
        if (!proposed.incidentDetails) proposed.incidentDetails = old.incidentDetails;
        if (proposed.caseDiaries === undefined) proposed.caseDiaries = old.caseDiaries;
        if (proposed.auditTrail === undefined) proposed.auditTrail = old.auditTrail;
        if (proposed.timeline === undefined) proposed.timeline = old.timeline;
        if (proposed.crimeDetailsData === undefined) proposed.crimeDetailsData = old.crimeDetailsData;
        if (proposed.legalAnalysis === undefined) proposed.legalAnalysis = old.legalAnalysis;
        if (old.documents?.length) proposed.documents = old.documents;
        if (old.reports?.length) proposed.reports = old.reports;
      }
      proposed.custodyUnit=old?.custodyUnit;
      proposed.recordTransfers=old?.recordTransfers;
      if(Number(proposed.firDate.slice(0,4))!==proposed.firYear)throw new Error("FIR year must match its registration date.");
      if(!isFirVisibleToUser(user,old || proposed))throw new FirRepositoryAccessError('FIR is outside your assignment or jurisdiction.');
      if(!old && !canRegisterFir(user.role) && user.role !== 'SUPER_ADMIN')throw new FirRepositoryAccessError('Only intake officers may register FIRs.');
      if(old && (old.firNumber!==proposed.firNumber || old.firYear!==proposed.firYear || old.policeStation!==proposed.policeStation || old.district!==proposed.district))throw new FirRepositoryAccessError('FIR identity and source jurisdiction cannot be overwritten.');
      if(old && iifContentChanged(old, proposed) && !canFillIifForms(user, old))throw new FirRepositoryAccessError('Only the FIR creator, assigned Investigating Officer, station SHO, or Developer Admin can fill IIF forms.');
      if(!isShoActor(user)){
        const assignmentChanged = IO_ASSIGNMENT_FIELDS.some(key => !sameJsonValue((old as unknown as Record<string, unknown>)?.[key] ?? null, (proposed as unknown as Record<string, unknown>)[key] ?? null));
        // Turning an Enquiry into an FIR carries its EO across; that hand-off is not
        // a fresh assignment. Every explicit assignment/change stays with the SHO.
        const carriedFromComplaint = !old && Boolean(proposed.sourceComplaintId);
        if(assignmentChanged && !carriedFromComplaint && source !== 'final-report')throw new FirRepositoryAccessError('Only the SHO can assign or change the Investigating Officer.');
      }
      if(old && change.expectedVersion===0 && old.persistenceVersion===1){const previous={...old} as Record<string,unknown>,incoming={...proposed} as Record<string,unknown>;for(const key of ['persistenceVersion','firNumber']){delete previous[key];delete incoming[key];}if(sameJsonValue(previous,incoming)){savedBatch.push(old);continue;}}
      if((old?.persistenceVersion || 0)!==change.expectedVersion)throw new FirRepositoryConflict('FIR changed on another device. Reload and retry.');
      if (old && source !== 'final-report') {
        const previous = old.challanRecords ?? [];
        const incoming = proposed.challanRecords ?? [];
        if (!isDeepStrictEqual(previous, incoming)) {
          const withoutCourtReceipt = ({ courtSubmittedAt, courtSubmittedBy, courtReceiptNo, submittedToCourt, ...challan }: (typeof incoming)[number]) => challan;
          const isSubmission = previous.length === incoming.length &&
            previous.every((challan, index) => {
              const next = incoming[index];
              return isDeepStrictEqual(challan, next) ||
                (!challan.submittedToCourt && next.submittedToCourt === true &&
                  isDeepStrictEqual(withoutCourtReceipt(challan), withoutCourtReceipt(next)));
            });
          if (!canManageLegacyChallan(user, old, isSubmission ? 'submit' : 'prepare')) {
            throw new FirRepositoryAccessError('You are not authorized to change challan records for this FIR.');
          }
        }
      }
      if(old && user.role==='ENQUIRY_OFFICER' && ['assignedIoId','assignedIoName','assignedIoPno','shoDecision','shoDecisionBy','shoDecisionAt'].some(key=>!sameJsonValue(old[key as keyof FIRItem],proposed[key as keyof FIRItem])))throw new FirRepositoryAccessError('Supervisory approval is required for assignment or SHO decisions.');
      if(!old && proposed.sourceComplaintId){
        const dupInBatch = savedBatch.some(f => f.sourceComplaintId === proposed.sourceComplaintId);
        let dupInStore = false;
        if (db) {
          const rows = await db.$queryRaw<{ id: string }[]>`SELECT id FROM "FirRecord" WHERE payload->>'sourceComplaintId' = ${proposed.sourceComplaintId} LIMIT 1`;
          dupInStore = rows.length > 0;
        } else if (allForCreate) {
          dupInStore = allForCreate.some(f => f.sourceComplaintId === proposed.sourceComplaintId);
        }
        if (dupInBatch || dupInStore) throw new FirRepositoryConflict('This complaint already has an FIR. Reload the existing FIR.');
      }
      const oldAudit=new Map(old?.auditTrail?.map(a=>[a.id,a]) || []);
      const newAuditEntries=(proposed.auditTrail || []).filter(a=>!oldAudit.has(a.id)).map(a=>({...a,officerName:user.name,role:user.role}));
      const mergedAuditTrail=[...(old?.auditTrail || []), ...newAuditEntries];
      let next={...proposed,persistenceVersion:change.expectedVersion+1,auditTrail:mergedAuditTrail};
      if (old) {
        const existingStatusHistory = Array.isArray((old as any).statusHistory) ? (old as any).statusHistory : [];
        const incomingStatusHistory = Array.isArray((next as any).statusHistory) ? (next as any).statusHistory : [];
        const baseStatusHistory = incomingStatusHistory.length >= existingStatusHistory.length ? incomingStatusHistory : existingStatusHistory;
        if (String(old.status || '').trim() !== String(next.status || '').trim()) {
          const nowIso = new Date().toISOString();
          next = {
            ...next,
            statusHistory: [
              ...baseStatusHistory,
              {
                status: next.status,
                previousStatus: old.status,
                date: nowIso,
                timestamp: nowIso,
                changedBy: user.name,
                changedById: user.id,
              },
            ],
          };
        } else if (baseStatusHistory.length > 0 && !Array.isArray((next as any).statusHistory)) {
          next = { ...next, statusHistory: baseStatusHistory };
        }
        const prevSec = String(old.actsAndSections || '').trim();
        const nextSec = String(next.actsAndSections || '').trim();
        if (prevSec !== nextSec && (prevSec || nextSec)) {
          const tokenize = (s: string) =>
            new Set(
              s
                .split(/[,;/\n]+/)
                .map((part) => part.trim())
                .filter(Boolean),
            );
          const prevSet = tokenize(prevSec);
          const nextSet = tokenize(nextSec);
          const added = [...nextSet].filter((t) => !prevSet.has(t));
          const removed = [...prevSet].filter((t) => !nextSet.has(t));
          const existingHistory = Array.isArray(old.sectionModificationHistory)
            ? old.sectionModificationHistory
            : [];
          const incomingHistory = Array.isArray(next.sectionModificationHistory)
            ? next.sectionModificationHistory
            : [];
          const baseHistory = incomingHistory.length >= existingHistory.length ? incomingHistory : existingHistory;
          next = {
            ...next,
            sectionModificationHistory: [
              ...baseHistory,
              {
                originalSection: prevSec || 'Nil',
                newSection: nextSec || 'Nil',
                sectionAdded: added.length ? added.join(', ') : 'Nil',
                sectionRemoved: removed.length ? removed.join(', ') : 'Nil',
                dateOfModification: new Date().toISOString(),
                modifiedBy: user.name,
                modifiedById: user.id,
              },
            ],
          };
        } else if (Array.isArray(old.sectionModificationHistory) && !Array.isArray(next.sectionModificationHistory)) {
          next = { ...next, sectionModificationHistory: old.sectionModificationHistory };
        }
      }
      if(!old){
        // Remember who entered this FIR so the creator can always edit it later.
        const initialNowIso = new Date().toISOString();
        const existingInitStatus = Array.isArray((next as any).statusHistory) ? (next as any).statusHistory : [];
        next={
          ...next,
          createdById:user.id,
          createdByName:user.name,
          statusHistory: existingInitStatus.length > 0 ? existingInitStatus : [{
            status: next.status,
            date: next.firDate || initialNowIso,
            timestamp: initialNowIso,
            changedBy: user.name,
            changedById: user.id,
          }],
        };
        let peers = yearNumberPeers.get(next.firYear);
        if (!peers) {
          if (db) {
            const rawPeers = await db.$queryRaw<{ firNumber: string; firYear: string; firDate: string; policeStation: string; district: string }[]>`
              SELECT COALESCE(payload->>'firNumber','') AS "firNumber",
                     COALESCE(payload->>'firYear','') AS "firYear",
                     COALESCE(payload->>'firDate','') AS "firDate",
                     COALESCE(payload->>'policeStation','') AS "policeStation",
                     COALESCE(payload->>'district','') AS "district"
              FROM "FirRecord"
              WHERE "registrationYear" = ${String(next.firYear)} OR payload->>'firYear' = ${String(next.firYear)}`;
            peers = rawPeers.map(r => {
              const loc = locations.location({ policeStation: r.policeStation, district: r.district }, 'name');
              return { firNumber: r.firNumber, firYear: Number(r.firYear) || next.firYear, firDate: r.firDate, policeStation: loc.policeStation, district: loc.district };
            });
          } else {
            peers = (allForCreate || []).map(f => ({ firNumber: f.firNumber, firYear: firYearOf(f), firDate: f.firDate, policeStation: f.policeStation, district: f.district }));
          }
          yearNumberPeers.set(next.firYear, peers);
        }
        const isZero = isZeroFirRecord(next);
        if (isZero) {
          const allocatedZero = nextZeroFirNumber(peers, next.policeStation, next.firYear);
          const hasTarget = Boolean((next.zeroFirTargetPs || next.actionTakenData?.transferredPs || '').trim());
          next = {
            ...next,
            isZeroFir: true,
            firNumber: allocatedZero,
            zeroFirSourcePs: next.zeroFirSourcePs || next.policeStation,
            zeroFirSourceDistrict: next.zeroFirSourceDistrict || next.district,
            zeroFirStatus: next.zeroFirStatus || (hasTarget ? 'TRANSFERRED' : 'PENDING'),
            zeroFirTransferredAt: hasTarget ? (next.zeroFirTransferredAt || new Date().toISOString()) : next.zeroFirTransferredAt,
            zeroFirTransferredBy: hasTarget ? (next.zeroFirTransferredBy || user.name) : next.zeroFirTransferredBy,
          };
        } else {
          const collision=peers.some(f=>!isZeroFirRecord(f as Partial<FIRItem>) && firYearOf(f)===next.firYear && stationMatches(next.policeStation,next.district,f.policeStation,f.district) && firSequenceNumber(f.firNumber,next.firYear)===firSequenceNumber(next.firNumber,next.firYear));
          if(change.preserveNumber){
            if(collision)throw new FirRepositoryConflict("Legacy FIR number conflicts with a server record. The browser backup is retained; review before importing.");
          }else{
            next={...next,firNumber:resolveNewFirNumber(peers,next.firNumber,next.firYear,next.policeStation,next.district)};
          }
        }
        peers.push({ firNumber: next.firNumber, firYear: next.firYear, firDate: next.firDate, policeStation: next.policeStation, district: next.district });
        // If converting a received Zero FIR into a Regular FIR, mark the source Zero FIR as converted.
        if (!isZero && next.isZeroFirTransferIn && next.originalZeroFirNumber && db) {
          const origMatches = await db.$queryRaw<{ id: string }[]>`
            SELECT id FROM "FirRecord"
            WHERE payload->>'firNumber' = ${next.originalZeroFirNumber}
              AND COALESCE(payload->>'isZeroFir', 'false') = 'true'
            LIMIT 1`;
          if (origMatches[0]?.id) {
            const [origZero] = await readCaseRecordsByIds<FIRItem>('firs', [origMatches[0].id], target, db);
            if (origZero && !origZero.convertedRegularFirNumber) {
              toWrite.push({
                ...origZero,
                zeroFirStatus: 'CONVERTED_TO_REGULAR',
                convertedRegularFirId: next.id,
                convertedRegularFirNumber: next.firNumber,
                convertedRegularFirAt: new Date().toISOString(),
                persistenceVersion: (origZero.persistenceVersion || 0) + 1,
                updatedAt: new Date().toISOString(),
              });
            }
          }
        }
      }
      savedBatch.push(next);
      toWrite.push(next);
    }
    if (toWrite.length) {
      await writeCaseRecordSubset('firs', target, toWrite.map(record => locations.caseRecord(record, 'id')), db, user.id);
    }
    return savedBatch;
  });
  patchFirReadCache(saved);
  return saved;
}

export async function saveCrossPsFirUpdates(
  ids: string[],
  updater: (byId: Map<string, FIRItem>) => FIRItem[],
  actorId: string
): Promise<FIRItem[]> {
  if (!ids.length) return [];
  const run = async (db?: Prisma.TransactionClient) => {
    const locations = await readMasterLocationReferences(db);
    const existing = usesPostgresStore()
      ? (await readCaseRecordsByIds<FIRItem>('firs', ids, file(), db)).map((r) =>
          canonicalFirRecord(locations.caseRecord(r, 'name'))
        )
      : (await readFirRecords(db)).filter((r) => ids.includes(r.id));
    const byId = new Map(existing.map((r) => [r.id, r]));
    const updated = updater(byId).map((next) => {
      const old = byId.get(next.id);
      return canonicalFirRecord({
        ...next,
        persistenceVersion: (old?.persistenceVersion || 0) + 1,
        updatedAt: new Date().toISOString(),
      });
    });
    if (updated.length) {
      await writeCaseRecordSubset(
        'firs',
        file(),
        updated.map((record) => locations.caseRecord(record, 'id')),
        db,
        actorId
      );
    }
    return updated;
  };
  const saved = usesPostgresStore()
    ? await withCaseRecordTransaction('firs', (db) => run(db), 60000)
    : await run();
  patchFirReadCache(saved);
  return saved;
}
