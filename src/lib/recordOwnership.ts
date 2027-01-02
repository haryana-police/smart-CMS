import { isDeveloperAdmin } from "@/lib/developerAdmin";
import { isUserAssignedIo, stationMatches } from "@/lib/firIntegrity";
import type { FIRItem } from "@/types";

/**
 * "The officer who entered a record can always edit it" ownership rules.
 *
 * A record keeps the identity of its creator (server-set on create). The creator
 * is allowed to edit their own record at any stage — including records that are
 * locked, advanced to the next form, or finalised. Every other user stays bound
 * by the existing role/workflow rules. The Developer Admin override remains on
 * top of this (with its own 24-hour backup + audit logging).
 */
export type OwnershipUser = {
  id?: string | null;
  pno?: string | null;
  name?: string | null;
  role?: string | null;
  stationName?: string | null;
  district?: string | null;
};

export type OwnershipFields = {
  createdById?: string | null;
  createdByName?: string | null;
  createdByUserId?: string | null;
  uploadedById?: string | null;
  uploadedBy?: string | null;
  ownerId?: string | null;
  registeredBy?: string | null;
  pno?: string | null;
  actualAuthor?: { pno?: string | null; name?: string | null } | null;
  auditTrail?: Array<{
    action?: string;
    performedByPno?: string | null;
    performedBy?: string | null;
  }> | null;
};

const norm = (value?: string | null) => String(value ?? "").trim().toLowerCase();

/** True when the user is the officer who created/uploaded this record. */
export function isRecordCreator(
  user: OwnershipUser | null | undefined,
  owner: OwnershipFields | null | undefined,
): boolean {
  if (!user || !owner) return false;
  const userId = norm(user.id);
  const userPno = norm(user.pno);
  const userName = norm(user.name);

  const ids = [owner.createdById, owner.createdByUserId, owner.uploadedById, owner.ownerId]
    .map(norm)
    .filter(Boolean);
  if (userId && ids.includes(userId)) return true;

  const pnos = [owner.pno, owner.actualAuthor?.pno].map(norm).filter(Boolean);
  if (userPno && pnos.includes(userPno)) return true;

  const names = [
    owner.createdByName,
    owner.uploadedBy,
    owner.registeredBy,
    owner.actualAuthor?.name,
  ]
    .map(norm)
    .filter(Boolean);
  if (userName && names.includes(userName)) return true;

  return false;
}

/** Creator or Developer Admin: the two identities allowed to override content. */
export function canEditRecord(
  user: OwnershipUser | null | undefined,
  owner: OwnershipFields | null | undefined,
): boolean {
  return isDeveloperAdmin(user) || isRecordCreator(user, owner);
}

/**
 * A General Diary entry has no dedicated created-by column. The first
 * `CREATED` audit event (written from the session on save) names its author;
 * `actualAuthor` is the fallback for rows that predate the audit trail.
 */
export function gdCreator(
  record: OwnershipFields | null | undefined,
): { pno?: string; name?: string } {
  if (!record) return {};
  const created = (record.auditTrail || []).find(
    (entry) => String(entry.action || "").toUpperCase() === "CREATED",
  );
  return {
    pno: created?.performedByPno?.trim() || record.actualAuthor?.pno?.trim() || undefined,
    name: created?.performedBy?.trim() || record.actualAuthor?.name?.trim() || undefined,
  };
}

export function isGdCreator(
  user: OwnershipUser | null | undefined,
  record: OwnershipFields | null | undefined,
): boolean {
  if (!user || !record) return false;
  const creator = gdCreator(record);
  if (creator.pno && norm(creator.pno) === norm(user.pno)) return true;
  if (creator.name && norm(creator.name) === norm(user.name)) return true;
  return false;
}

/** Creator or Developer Admin for a General Diary entry. */
export function canEditGdRecord(
  user: OwnershipUser | null | undefined,
  record: OwnershipFields | null | undefined,
): boolean {
  return isDeveloperAdmin(user) || isGdCreator(user, record);
}

/**
 * IIF forms (Crime Details IIF-II, Arrest Docs IIF-III, Property Seizure
 * IIF-IV) may be filled by the FIR's creator, the assigned Investigating
 * Officer, the station SHO (including on completed FIRs without reopening),
 * or the Developer Admin. There is no order/prerequisite between the forms —
 * any of these officers can open and fill them in any order.
 */
export function canFillIifForms(
  user: OwnershipUser | null | undefined,
  fir: FIRItem | null | undefined,
): boolean {
  if (!user || !fir) return false;
  const isSameStationSho =
    String(user.role ?? "").toUpperCase() === "SHO" &&
    (!user.stationName ||
      stationMatches(user.stationName, user.district ?? undefined, fir.policeStation, fir.district));
  const assignedUser = {
    id: user.id ?? undefined,
    pno: user.pno ?? undefined,
    name: user.name ?? undefined,
    role: user.role ?? undefined,
  };
  return (
    isDeveloperAdmin(user) ||
    isSameStationSho ||
    isRecordCreator(user, fir) ||
    isUserAssignedIo(assignedUser, fir)
  );
}
