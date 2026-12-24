import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { apiAccess, forbidden } from '@/lib/apiSecurity';
import { prisma } from '@/lib/prisma';
import { isSpOrUnallottedDsp } from '@/lib/officerRoles';
import { currentJurisdiction, type CustodyUnit, type RecordTransfer } from '@/lib/recordCustody';
import { readFirRecords, updateFirTransfer, FirRepositoryConflict } from '@/services/firRepository';
import { readComplaints, updateComplaintTransfer, ComplaintConflict } from '@/services/complaintRepository';
import type { ComplaintItem, FIRItem, UserSession } from '@/types';

export const runtime = 'nodejs';
type CaseRecord = FIRItem | ComplaintItem;
const kinds = z.enum(['FIR', 'COMPLAINT']);
const id = z.string().min(1).max(200);
const officerSchema = z.object({
  id: id,
  name: z.string().trim().min(1).max(200),
  role: z.string().trim().max(100).optional(),
  rank: z.string().trim().max(100).optional(),
  pno: z.string().trim().max(100).optional(),
});
const request = z.discriminatedUnion('action', [
  z.object({ action: z.literal('request'), kind: kinds, recordId: id, destinationId: id, reason: z.string().trim().min(1).max(1000) }),
  z.object({ action: z.literal('direct'), kind: kinds, recordId: id, destinationId: id, reason: z.string().trim().min(1).max(1000), markedTo: officerSchema.optional() }),
  z.object({ action: z.literal('decide'), kind: kinds, recordId: id, transferId: id, decision: z.enum(['APPROVED', 'REJECTED']), note: z.string().trim().min(1).max(1000) }),
]);
const normalize = (value: string) => value.trim().toLowerCase();
const sameDistrict = (a: string, b: string) => normalize(a) === normalize(b);
const supervisor = (user: UserSession) => isSpOrUnallottedDsp(user);
const eligible = (user: UserSession) => Boolean(supervisor(user) || (user.unitId && user.role === 'SHO'));

function controls(user: UserSession, unit: CustodyUnit) {
  return user.role === 'SUPER_ADMIN' || (supervisor(user) && sameDistrict(user.district, unit.district)) || user.unitId === unit.id;
}

function canDecide(user: UserSession, transfer: RecordTransfer) {
  return supervisor(user) && user.id !== transfer.requestedBy && controls(user, transfer.from) && controls(user, transfer.to);
}

function sourceUnit(record: CaseRecord, units: CustodyUnit[]) {
  if (record.custodyUnit) return units.find(unit => unit.id === record.custodyUnit?.id);
  const scope = currentJurisdiction(record);
  const matches = units.filter(unit => sameDistrict(unit.district, scope.district ?? '') && normalize(unit.name) === normalize(scope.policeStation ?? ''));
  return matches.length === 1 ? matches[0] : undefined;
}

class TransferError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!eligible(user)) return forbidden();
  const unitsOnly = new URL(req.url).searchParams.get('unitsOnly') === '1';
  const units = await prisma.policeUnit.findMany({
    select: { id: true, name: true, district: true, type: true, parentId: true },
    orderBy: [{ district: 'asc' }, { name: 'asc' }],
  });
  if (unitsOnly) {
    return Response.json({ units }, { headers: { 'Cache-Control': 'private, no-store' } });
  }
  const [firs, complaints] = await Promise.all([readFirRecords(), readComplaints()]);
  const rows = [...firs, ...complaints].flatMap(record => {
    const kind = 'complaintNumber' in record ? 'COMPLAINT' : 'FIR';
    const reference = 'complaintNumber' in record ? record.complaintNumber : record.firNumber;
    const unit = sourceUnit(record, units);
    const transfers = (record.recordTransfers ?? []).filter(transfer => controls(user, transfer.from) || controls(user, transfer.to));
    const canRequest = Boolean(unit && controls(user, unit) && !transfers.some(transfer => transfer.status === 'PENDING'));
    if (!canRequest && !transfers.length) return [];
    return [{ kind, id: record.id, reference, unit, canRequest, transfers: transfers.map(transfer => ({ ...transfer, canDecide: transfer.status === 'PENDING' && canDecide(user, transfer) })) }];
  });
  return Response.json({ units, rows }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!eligible(user)) return forbidden();
  const parsed = request.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Enter the required transfer details.' }, { status: 400 });
  const input = parsed.data;
  const officer: UserSession = user;
  try {
    const units = await prisma.policeUnit.findMany({ select: { id: true, name: true, district: true } });
    function change<T extends CaseRecord>(record: T): T {
      const from = sourceUnit(record, units);
      const history = record.recordTransfers ?? [];
      if (input.action === 'direct') {
        if (!supervisor(officer)) throw new TransferError('Only SP, Super Admin, or authorized supervisory officer can execute direct transfers.', 403);
        const to = units.find(unit => unit.id === input.destinationId);
        if (!to) throw new TransferError('Choose a valid destination station or office.', 400);
        if (!controls(officer, to)) throw new TransferError('Destination unit is outside your district.', 403);
        const fromUnit: CustodyUnit = from || {
          id: officer.unitId || `sp_office_${normalize(officer.district)}`,
          name: ('policeStation' in record && record.policeStation) ? String(record.policeStation) : `SP Office ${officer.district}`,
          district: ('district' in record && record.district) ? String(record.district) : officer.district,
        };
        const now = new Date().toISOString();
        const fromOfficer = 'complaintNumber' in record
          ? (() => {
              const c = record as ComplaintItem;
              return c.assignedEoName ? { id: c.assignedEoId || '', name: c.assignedEoName, rank: c.assignedEoRank, pno: c.assignedEoPno } : undefined;
            })()
          : (() => {
              const f = record as FIRItem;
              return f.assignedIoName ? { id: f.assignedIoId || '', name: f.assignedIoName, rank: f.assignedIoRank, pno: f.assignedIoPno } : undefined;
            })();
        const transferEntry: RecordTransfer = {
          id: randomUUID(),
          from: fromUnit,
          to,
          reason: input.reason,
          requestedBy: officer.id,
          requestedByName: officer.name,
          requestedAt: now,
          status: 'APPROVED',
          transferType: 'DIRECT',
          fromOfficer,
          markedTo: input.markedTo,
          decidedBy: officer.id,
          decidedAt: now,
          decisionNote: input.reason,
        };
        const baseUpdate = {
          ...record,
          custodyUnit: to,
          policeStation: to.name,
          district: to.district,
          recordTransfers: [...history, transferEntry],
          updatedAt: now,
        };
        if ('complaintNumber' in record) {
          return {
            ...baseUpdate,
            assignedEoId: input.markedTo?.id || undefined,
            assignedEoName: input.markedTo?.name || undefined,
            assignedEoRank: input.markedTo?.rank || undefined,
            assignedEoPno: input.markedTo?.pno || undefined,
            assignedEoRole: input.markedTo?.role || undefined,
            currentComplaintOwnerId: input.markedTo?.id || undefined,
            assignedAt: input.markedTo ? now : undefined,
            status: input.markedTo ? 'PENDING' : record.status,
            isTransferred: fromUnit.id !== to.id,
            transferredToPoliceStation: to.name,
          };
        }
        return {
          ...baseUpdate,
          assignedIoId: input.markedTo?.id || undefined,
          assignedIoName: input.markedTo?.name || undefined,
          assignedIoRank: input.markedTo?.rank || undefined,
          assignedIoPno: input.markedTo?.pno || undefined,
          assignedAt: input.markedTo ? now : undefined,
        };
      }
      if (input.action === 'request') {
        if (!from || !controls(officer, from)) throw new TransferError('Record is outside your unit or its registration unit needs review.', 403);
        if (history.some(transfer => transfer.status === 'PENDING')) throw new TransferError('A request is already pending.', 409);
        const to = units.find(unit => unit.id === input.destinationId);
        if (!to || to.id === from.id) throw new TransferError('Choose a different destination unit.', 400);
        return { ...record, recordTransfers: [...history, {
          id: randomUUID(), from, to, reason: input.reason, requestedBy: officer.id, requestedAt: new Date().toISOString(), status: 'PENDING',
        }] };
      }
      const pending = history.find(transfer => transfer.id === input.transferId);
      if (!pending || !canDecide(officer, pending)) throw new TransferError('You cannot decide this request.', 403);
      if (pending.status !== 'PENDING' || from?.id !== pending.from.id) throw new TransferError('This request has already changed. Refresh and retry.', 409);
      const destination = units.find(unit => unit.id === pending.to.id);
      if (input.decision === 'APPROVED' && (!destination || !controls(officer, destination))) throw new TransferError('Destination unit has changed. Review the request again.', 409);
      const updated = { ...record, recordTransfers: history.map(transfer => transfer.id === pending.id ? {
        ...transfer, status: input.decision, decidedBy: officer.id, decidedAt: new Date().toISOString(), decisionNote: input.note,
      } : transfer) };
      if (input.decision === 'REJECTED') return updated;
      return { ...updated, custodyUnit: destination,
        ...('complaintNumber' in record
          ? { assignedEoId: undefined, assignedEoPno: undefined, assignedEoName: undefined, currentComplaintOwnerId: undefined }
          : { assignedIoId: undefined, assignedIoPno: undefined, assignedIoName: undefined }),
      };
    }
    const saved = input.kind === 'FIR' ? await updateFirTransfer(input.recordId, change) : await updateComplaintTransfer(input.recordId, change);
    return saved ? Response.json({ success: true }) : Response.json({ error: 'Record not found.' }, { status: 404 });
  } catch (error) {
    const status = error instanceof TransferError ? error.status : error instanceof FirRepositoryConflict || error instanceof ComplaintConflict ? 409 : 503;
    return Response.json({ error: status === 503 ? 'Transfer could not be saved. Retry shortly.' : (error as Error).message }, { status });
  }
}
