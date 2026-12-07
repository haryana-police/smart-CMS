// Shared matching logic for releasing case assignments when an officer leaves a
// station (transfer, deactivation or account deletion). Complaints store the
// assignment as assignedEo* fields and FIRs as assignedIo* fields, but both keep
// the same triple: officer id, PNO and name. The matcher accepts that triple so
// the repositories can share one rule set.

export interface OfficerIdentity {
  id?: string;
  pno?: string;
  fullName?: string;
}

export interface StoredAssignment {
  id?: string;
  pno?: string;
  name?: string;
}

export interface AssignmentReleaseMeta {
  reason: string;
  transferredTo?: string;
  performedBy: string;
  performedByRole: string;
}

export interface AssignmentReleaseResult {
  released: number;
  references: string[];
}

export function normalizeAssignedPno(value?: string): string {
  return (value || '').replace(/^HR[-\s]?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
}

export function normalizeAssignedName(value?: string): string {
  return (value || '')
    .toLowerCase()
    .replace(/\b(sho|inspector|sub-inspector|sub inspector|assistant sub-inspector|assistant sub inspector|si|asi|hc|head constable|constable|dsp|sp)\b/gi, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

// An assignment belongs to the officer when the stored id matches, or the stored
// PNO matches, or — only when the record carries neither id nor PNO — the stored
// name matches. Name matching stays conservative so two officers sharing a name
// are never confused when a stronger identifier exists.
export function officerAssignmentMatches(officer: OfficerIdentity, assigned: StoredAssignment): boolean {
  if (officer.id && assigned.id && assigned.id === officer.id) return true;
  const officerPno = normalizeAssignedPno(officer.pno);
  const assignedPno = normalizeAssignedPno(assigned.pno);
  if (officerPno && assignedPno && officerPno === assignedPno) return true;
  if (assigned.id || assigned.pno) return false;
  const officerName = normalizeAssignedName(officer.fullName);
  const assignedName = normalizeAssignedName(assigned.name);
  return Boolean(officerName && assignedName && officerName === assignedName);
}
