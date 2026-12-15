import { caseStoreFreshVersion, readCaseRecords, usesPostgresStore, withCaseRecordTransaction, writeCaseRecords } from "@/lib/runtimeJsonStore";
import type { Prisma } from "@prisma/client";
import { readMasterLocationReferences } from "@/services/masterLocationReferences";
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { FIRItem, UserSession } from '@/types';
import { canManageLegacyChallan, canRegisterFir, firSequenceNumber, firYearOf, isFirVisibleToUser, resolveNewFirNumber, stationMatches } from '@/lib/firIntegrity';
import { officerAssignmentMatches, type AssignmentReleaseMeta, type AssignmentReleaseResult } from '@/lib/officerAssignment';
import { isDeepStrictEqual } from 'node:util';

const file=()=>process.env.CMS_FIR_STORE_PATH || path.join(process.cwd(),'prisma','firs-store.json');
const sameJsonValue = (left: unknown, right: unknown) =>
  isDeepStrictEqual(
    left === undefined ? null : JSON.parse(JSON.stringify(left)),
    right === undefined ? null : JSON.parse(JSON.stringify(right))
  );
export class FirRepositoryConflict extends Error {}
export class FirRepositoryAccessError extends Error {}
const recordSchema=z.object({id:z.string().min(1).max(200),firNumber:z.string().min(1).max(100),firYear:z.number().int().min(1900).max(2200),firDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value,'Invalid FIR date'),policeStation:z.string().min(1),district:z.string().min(1),status:z.string().min(1),complainantName:z.string(),createdAt:z.string().optional(),challanRecords:z.array(z.object({id:z.string().min(1),submittedToCourt:z.boolean().optional()}).passthrough()).max(10000).optional(),accusedList:z.array(z.object({id:z.string().optional(),name:z.string()}).passthrough()).max(1000).optional(),documents:z.array(z.object({id:z.string(),title:z.string(),fileName:z.string(),uploadedBy:z.string(),uploadedAt:z.string()}).passthrough()).max(5000).optional(),caseDiaries:z.array(z.object({id:z.string(),officer:z.string(),summary:z.string(),details:z.string()}).passthrough()).max(10000).optional(),reports:z.array(z.object({id:z.string(),title:z.string()}).passthrough()).max(5000).optional(),auditTrail:z.array(z.object({id:z.string(),action:z.string(),timestamp:z.string()}).passthrough()).max(10000).optional()}).passthrough();
const changesSchema=z.array(z.object({record:recordSchema,expectedVersion:z.number().int().nonnegative(),preserveNumber:z.boolean().optional()})).min(1).max(500);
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
  try{const data=await readCaseRecords<FIRItem>('firs',file(),db);if(!Array.isArray(data))throw new Error('Invalid FIR store.');const locations = await readMasterLocationReferences(db); return data.map(record => canonicalFirRecord(locations.caseRecord(record, 'name')));}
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
  return withFirStore(records => {
    const index = records.findIndex(record => record.id === id);
    if (index < 0) return null;
    const current = records[index];
    return records[index] = { ...update(current), persistenceVersion: (current.persistenceVersion || 0) + 1 };
  });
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
  return withFirStore(records => {
    const saved:FIRItem[]=[];
    if(new Set(changes.map(c=>c.record.id)).size!==changes.length)throw new FirRepositoryConflict('Duplicate FIR identifiers.');
    for(const change of changes){
      const proposed=change.record as unknown as FIRItem,index=records.findIndex(f=>f.id===proposed.id),old=records[index];
      proposed.custodyUnit=old?.custodyUnit;
      proposed.recordTransfers=old?.recordTransfers;
      if(Number(proposed.firDate.slice(0,4))!==proposed.firYear)throw new Error("FIR year must match its registration date.");
      if(!isFirVisibleToUser(user,old || proposed))throw new FirRepositoryAccessError('FIR is outside your assignment or jurisdiction.');
      if(!old && !canRegisterFir(user.role))throw new FirRepositoryAccessError('Only intake officers may register FIRs.');
      if(old && (old.firNumber!==proposed.firNumber || old.firYear!==proposed.firYear || old.policeStation!==proposed.policeStation || old.district!==proposed.district))throw new FirRepositoryAccessError('FIR identity and source jurisdiction cannot be overwritten.');
      if(old && change.expectedVersion===0 && old.persistenceVersion===1){const previous={...old} as Record<string,unknown>,incoming={...proposed} as Record<string,unknown>;for(const key of ['persistenceVersion','firNumber']){delete previous[key];delete incoming[key];}if(sameJsonValue(previous,incoming)){saved.push(old);continue;}}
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
      if(!old && proposed.sourceComplaintId && records.some(f=>f.sourceComplaintId===proposed.sourceComplaintId))throw new FirRepositoryConflict('This complaint already has an FIR. Reload the existing FIR.');
      const oldAudit=new Map(old?.auditTrail?.map(a=>[a.id,a]) || []);
      const newAuditEntries=(proposed.auditTrail || []).filter(a=>!oldAudit.has(a.id)).map(a=>({...a,officerName:user.name,role:user.role}));
      const mergedAuditTrail=[...(old?.auditTrail || []), ...newAuditEntries];
      let next={...proposed,persistenceVersion:change.expectedVersion+1,auditTrail:mergedAuditTrail};
      if(!old){
        // The station register — including every uploaded FIR — is the only
        // authority for the next number. A client that has not hydrated it yet
        // proposes FIR/0001; it must receive the real next number instead of
        // reopening a series the station has already used.
        const collision=records.some(f=>firYearOf(f)===next.firYear && stationMatches(next.policeStation,next.district,f.policeStation,f.district) && firSequenceNumber(f.firNumber,next.firYear)===firSequenceNumber(next.firNumber,next.firYear));
        if(change.preserveNumber){
          if(collision)throw new FirRepositoryConflict("Legacy FIR number conflicts with a server record. The browser backup is retained; review before importing.");
        }else{
          next={...next,firNumber:resolveNewFirNumber(records,next.firNumber,next.firYear,next.policeStation,next.district)};
        }
      }
      if(index<0)records.push(next);else records[index]=next;
      saved.push(next);
    }
    return saved;
  }, user.id);
}
