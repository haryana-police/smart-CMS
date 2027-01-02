import { isMhcOrMmRole } from "@/lib/officerRoles";
import type { TransferableRecord } from './recordCustody';
import type { FIRItem } from '@/types';
import { MOCK_ENQUIRY_OFFICERS } from '@/lib/mockData';
import { isZeroFirRecord } from '@/lib/zeroFir';

/** Only the Station House Officer may register a fresh FIR. */
export function canRegisterFir(role?: string): boolean {
  return role === 'SHO' || role === 'SUPER_ADMIN';
}

/** Only the SHO may register an NCR. */
export function canRegisterNcr(role?: string): boolean {
  return role === 'SHO' || role === 'SUPER_ADMIN';
}

export function canManageLegacyChallan(
  user: NonNullable<Parameters<typeof isFirVisibleToUser>[0]>,
  fir: FIRItem,
  action: 'prepare' | 'submit',
): boolean {
  if (!isFirVisibleToUser(user, fir)) return false;
  if (['SUPER_ADMIN', 'SHO', 'SP_DISTRICT', 'DSP_SUBDIV', 'ASP_HQ'].includes(user.role || '')) return true;
  if (user.role === 'ENQUIRY_OFFICER' && isUserAssignedIo(user, fir)) return true;
  return action === 'submit' && isMhcOrMmRole(user.role);
}

// Imported registers (chandinibagh/part-b seeds, legacy browser backups) carry
// firYear as a string ("2026"), firDate as DD/MM/YYYY and station names in the
// HRMS spelling ("CHANDNIBAGH"). A strict === against the numeric year (or
// against the typed station name) silently dropped every imported record, which
// made the register restart at FIR/0001 for a station whose register actually
// sat at FIR/0561/2026. Read each part leniently, in the order the data itself
// provides it: explicit year, then registration date, then the FIR number.
export function firYearOf(fir: Pick<FIRItem, 'firNumber' | 'firYear'> & Partial<Pick<FIRItem, 'firDate'>>): number {
  const direct = Number(fir.firYear);
  if (Number.isInteger(direct) && direct >= 1900 && direct <= 2200) return direct;
  const fromDate = firYearFromDate(fir.firDate);
  if (Number.isInteger(fromDate)) return fromDate;
  const fromNumber = /[-/](\d{4})\s*$/.exec(String(fir.firNumber || ''));
  return fromNumber ? Number(fromNumber[1]) : NaN;
}

/**
 * The registration year of a date as the register stores it: ISO (2026-12-10)
 * or the legacy Indian DD/MM/YYYY (10/12/2026) produced by the importers.
 * Parsing the string directly keeps the year independent of the host clock and
 * timezone — a test VM behind UTC must not register a 1 January FIR in the
 * previous year's series.
 */
export function firYearFromDate(value?: string): number {
  const text = String(value || '').trim();
  const iso = /^(\d{4})[-/.]\d{1,2}[-/.]\d{1,2}/.exec(text);
  if (iso) {
    const year = Number(iso[1]);
    return year >= 1900 && year <= 2200 ? year : NaN;
  }
  const indian = /^\d{1,2}[-/.]\d{1,2}[-/.](\d{4})/.exec(text);
  if (indian) {
    const year = Number(indian[1]);
    return year >= 1900 && year <= 2200 ? year : NaN;
  }
  return NaN;
}

/**
 * Sequence number of an FIR number in any spelling the register contains:
 * "FIR/0561/2026", "FIR-561-2026", "FIR No. 561/2026", "ZERO FIR/0001/2025".
 * Returns NaN for a number that carries no usable sequence (e.g. "FIR//2026")
 * so one corrupt row cannot drag the whole series back to 0001.
 */
export function firSequenceNumber(firNumber?: string, year?: number): number {
  const text = String(firNumber || '').trim();
  if (!text) return NaN;
  const wanted = Number.isInteger(Number(year)) && Number(year) >= 1900 ? Number(year) : NaN;
  let fallback = NaN;
  for (const match of text.matchAll(/(\d+)\s*[-/]\s*(\d{4})(?!\d)/g)) {
    const sequence = Number(match[1]);
    const matchYear = Number(match[2]);
    if (!Number.isInteger(matchYear) || matchYear < 1900 || matchYear > 2200) continue;
    if (Number.isFinite(wanted) && matchYear === wanted) return sequence;
    if (!Number.isFinite(fallback)) fallback = sequence;
  }
  return fallback;
}

type RegisterFir = Pick<FIRItem, 'firNumber' | 'firYear' | 'policeStation'> & Partial<Pick<FIRItem, 'district'>>;

/** Strips any leading "FIR/" (or "FIR-") prefix for display. */
export function formatFirNumber(value?: string | null): string {
  return String(value ?? '').replace(/^FIR\s*[/-]\s*/i, '');
}

export function nextFirNumber(
  firs: RegisterFir[],
  year: number,
  policeStation?: string,
  district?: string
): string {
  const hasStation = Boolean((policeStation || '').trim());

  const filtered = firs.filter((f) => {
    if (isZeroFirRecord(f as Partial<FIRItem>)) return false;
    if (firYearOf(f) !== year) return false;
    if (!hasStation) return true;
    // The form speaks "PS Chandni Bagh Panipat"; HRMS/imports say
    // "CHANDNIBAGH". Both name one register, so compare by station tokens.
    return stationMatches(policeStation, district, f.policeStation, f.district);
  });

  const maximum = filtered.reduce((max, f) => {
    const sequence = firSequenceNumber(f.firNumber, year);
    return Number.isFinite(sequence) ? Math.max(max, sequence) : max;
  }, 0);

  return `${String(maximum + 1).padStart(4, '0')}/${year}`;
}

/**
 * Which number a new FIR of this station/year may carry. The register is the
 * authority: a number that is missing, unreadable, already used, or behind the
 * station's last number — a stale tab, or an upload the browser has not
 * hydrated yet — is replaced by the next free one. A number the officer took
 * from the physical register ahead of the series is kept.
 */
export function resolveNewFirNumber(
  firs: RegisterFir[],
  proposed: string | undefined,
  year: number,
  policeStation?: string,
  district?: string
): string {
  const allocated = nextFirNumber(firs, year, policeStation, district);
  const proposedSequence = firSequenceNumber(proposed, year);
  const nextSequence = firSequenceNumber(allocated, year);
  if (!Number.isFinite(proposedSequence) || proposedSequence < nextSequence) return allocated;
  const collision = firs.some(
    (f) =>
      !isZeroFirRecord(f as Partial<FIRItem>) &&
      firYearOf(f) === year &&
      (!policeStation || stationMatches(policeStation, district, f.policeStation, f.district)) &&
      firSequenceNumber(f.firNumber, year) === proposedSequence
  );
  return collision ? allocated : String(proposed);
}

const istDateFormatter = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});

export function firPendingDays(fir:Pick<FIRItem,'firDate'|'status'|'finalFormDate'>,now=new Date()):number {
  const terminal=/CHARGESHEET|CLOSED|CLOSURE|CANCELLED|UNTRACED|DISPOSED/.test(fir.status);
  const end=terminal?fir.finalFormDate:istDateFormatter.format(now);
  if(!end)return 0;
  const days=(Date.parse(end.slice(0,10))-Date.parse(fir.firDate.slice(0,10)))/86400000;
  return Number.isFinite(days)?Math.max(0,Math.floor(days)):0;
}

// Station names arrive from two different sources: HRMS/PoliceUnit records
// ("CHANDNIBAGH", "Cyber Crime Police Station Panipat") and FIR payloads
// ("PS Chandni Bagh Panipat"). Comparing the raw strings hides a station's
// whole register from its own SHO, so reduce both to a stable key first.
const stationStopWords = new Set(['ps', 'p', 'police', 'station', 'stn', 'thana', 'the', 'of', 'distt', 'district', 'haryana']);
function stationTokens(value?: string, district?: string): string[] {
  const districtTokens = new Set(
    (district || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter(Boolean),
  );
  return (value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(token => token && !stationStopWords.has(token) && !districtTokens.has(token));
}

export function stationMatchKey(value?: string, district?: string): string {
  return stationTokens(value, district).sort().join('');
}

// One side often carries the district ("PS City Panipat") and the other does not
// ("CHANDNIBAGH"), so a district token stripper applied to only one of them
// hides the station from itself. Compare every key a name can produce — with
// and without its district tokens — joined in both the written and sorted order.
function stationKeys(value?: string, district?: string): Set<string> {
  const keys = new Set<string>();
  for (const tokens of [stationTokens(value), stationTokens(value, district)]) {
    if (!tokens.length) continue;
    keys.add(tokens.join(''));
    keys.add([...tokens].sort().join(''));
  }
  return keys;
}

// "CHANDNIBAGH" and "PS Chandni Bagh Panipat" name the same station; so do
// "Cyber Crime Police Station" and "PS Cyber Crime". Compare the joined tokens
// in both the written and sorted order so either spelling matches.
export function stationMatches(aName?: string, aDistrict?: string, bName?: string, bDistrict?: string): boolean {
  if (!(aName || '').trim() || !(bName || '').trim()) return false;
  if ((aName || '').trim().toLowerCase() === (bName || '').trim().toLowerCase()) return true;
  const a = stationKeys(aName, aDistrict);
  if (!a.size) return false;
  for (const key of stationKeys(bName, bDistrict)) {
    if (a.has(key)) return true;
  }
  return false;
}

export function isFirVisibleToUser(
  user?: { id?: string; pno?: string; name?: string; role?: string; rank?: string; stationName?: string; district?: string; unitId?: string; jurisdictionUnits?: string[]; sitFirIds?: string[] } | null,
  fir?: Pick<FIRItem, 'id' | 'assignedIoId' | 'assignedIoName' | 'policeStation'> & Partial<Pick<FIRItem, 'district'>> & TransferableRecord | null
): boolean {
  if (!user || !fir) return false;

  // SIT creators/members are granted view access to every FIR clubbed in their
  // SIT (the session carries this list as `sitFirIds`).
  if (fir.id && user.sitFirIds?.length && user.sitFirIds.includes(fir.id)) return true;

  const role = user.role || '';
  if (role === 'SUPER_ADMIN') return true;

  // Intra-state transferred Zero FIRs are also visible to the receiving PS & its district superiors.
  const zeroFir = fir as Partial<FIRItem>;
  if (
    isZeroFirRecord(zeroFir) &&
    zeroFir.zeroFirTransferType !== 'OUT_OF_STATE' &&
    zeroFir.zeroFirTargetPs
  ) {
    const norm = (value?: string) => (value || '').trim().toLowerCase();
    const targetDist = norm(zeroFir.zeroFirTargetDistrict);
    const sameTargetDist = !targetDist || norm(user.district) === targetDist;
    if (sameTargetDist && stationMatches(user.stationName, user.district, zeroFir.zeroFirTargetPs, zeroFir.zeroFirTargetDistrict)) {
      if (role === 'SHO' || isMhcOrMmRole(role) || user.id === 'usr_sho_1' || user.id === 'usr_mhc_1') {
        return true;
      }
    }
    if (sameTargetDist && (role === 'SP_DISTRICT' || role === 'ASP_HQ' || (role === 'DSP_SUBDIV' && (user.rank === 'ASP' || !user.jurisdictionUnits?.length || user.jurisdictionUnits.some(name => stationMatches(name, user.district, zeroFir.zeroFirTargetPs, zeroFir.zeroFirTargetDistrict)))))) {
      return true;
    }
  }

  if (fir.custodyUnit && !user.unitId && role !== 'SUPER_ADMIN') return false;
  const jurisdiction = fir.custodyUnit ? { district: fir.custodyUnit.district, policeStation: fir.custodyUnit.name } : fir;
  const isSuperior =
    role === "DSP_SUBDIV" ||
    role === "SP_DISTRICT" ||
    role === "ASP_HQ" ||
    role === "SUPER_ADMIN";

  // Superior district officers (SP, ASP, DSP, Super Admin) see all FIRs across all stations in the district
  if (role === 'SUPER_ADMIN') return true;
  const norm = (value?: string) => (value || '').trim().toLowerCase();
  if (user.unitId && (!norm(user.district) || norm(user.district) !== norm(jurisdiction.district))) return false;
  if (role === 'DSP_SUBDIV' && user.unitId && user.rank !== 'ASP' && user.jurisdictionUnits?.length) {
    return Boolean(user.jurisdictionUnits?.some(name => stationMatches(name, user.district, jurisdiction.policeStation, jurisdiction.district)));
  }
  if (isSuperior) {
    return Boolean(norm(user.district) && norm(jurisdiction.district) && norm(user.district) === norm(jurisdiction.district));
  }

  if (fir.custodyUnit && user.unitId !== fir.custodyUnit.id) return false;

  // Station-level personnel: SHO and MHC see every record of their station.
  const isStationStaff =
    role === "SHO" ||
    role === "INCHARGE" ||
    isMhcOrMmRole(role) ||
    user.id === "usr_sho_1" ||
    user.id === "usr_mhc_1";

  if (isStationStaff) {
    // If user has a police station assigned, only show FIRs of their station
    if (user.stationName && jurisdiction.policeStation) {
      if (fir.custodyUnit && user.unitId) return user.unitId === fir.custodyUnit.id;
      return stationMatches(user.stationName, user.district, jurisdiction.policeStation, jurisdiction.district);
    }
    return false;
  }

  // Investigating / Enquiry Officers and other readers: ONLY the records assigned to them —
  // never another officer's case and never the whole station list. Assignment is the
  // permission itself, so an assigned case stays visible even across a station boundary.
  return isUserAssignedIo(user, fir);
}

export function isUserAssignedIo(
  user?: { id?: string; pno?: string; name?: string; role?: string } | null,
  fir?: Pick<FIRItem, 'assignedIoId' | 'assignedIoName'> | null
): boolean {
  if (!user || !fir) return false;
  if (!fir.assignedIoId && !fir.assignedIoName) return false;

  // 1. Direct ID / UPC match
  if (fir.assignedIoId && (fir.assignedIoId === user.id || fir.assignedIoId === user.pno)) {
    return true;
  }

  // 2. Cross-reference MOCK_ENQUIRY_OFFICERS (e.g. usr_eo_1 <=> eo_1, eo-001, etc.)
  const matchedOfficer = MOCK_ENQUIRY_OFFICERS.find((eo) => {
    if (user.id && (eo.id === user.id || `usr_${eo.id}` === user.id || eo.id === user.id.replace(/^usr_/, ""))) {
      return true;
    }
    if (user.pno && eo.pno && eo.pno === user.pno) {
      return true;
    }
    return false;
  });

  if (matchedOfficer) {
    if (
      fir.assignedIoId &&
      (fir.assignedIoId === matchedOfficer.id ||
        fir.assignedIoId === `usr_${matchedOfficer.id}` ||
        fir.assignedIoId.replace(/^eo-?0*/, "") === matchedOfficer.id.replace(/^eo_?0*/, ""))
    ) {
      return true;
    }
  }

  // 3. Name normalization comparison (strips titles/ranks: Sub-Inspector, SI, ASI, HC, Inspector, etc.)
  if (!fir.assignedIoId && fir.assignedIoName && user.name) {
    const normalize = (s: string) =>
      s
        .toLowerCase()
        .replace(/\b(sho|inspector|sub-inspector|sub inspector|si|asi|hc|head constable|constable|dsp|sp)\b/gi, "")
        .replace(/[^a-z0-9]/g, "")
        .trim();

    const firIo = normalize(fir.assignedIoName);
    const uName = normalize(user.name);

    if (firIo && uName && firIo === uName) {
      return true;
    }
  }

  return false;
}


import type { FIRTrackingState, ChallanMode, ChallanType } from '@/types';

// The only tracking states the workflow understands. Imports from external
// sources have been observed writing other values (e.g. "ACTIVE"), which makes
// records invisible to every tracking view that compares against these
// literals — so an unrecognized stored value is treated as "not set".
const VALID_TRACKING_STATES: readonly string[] = ['PART_A_FRESH', 'PART_B_PARTIAL', 'PART_B_UNDER_CHECKING', 'PART_B_REOPEN', 'COMPLETED'];

/**
 * Resolves the authoritative tracking state of an FIR.
 * If trackingState is already set to a valid state, returns it.
 * Otherwise, maps existing historical status cleanly:
 * - Direct closure/cancelled/untraced -> COMPLETED
 * - Chargesheet filed without ongoing reopen/partial -> COMPLETED
 * - Default -> PART_A_FRESH
 */
export function getAuthoritativeTrackingState(fir: Pick<FIRItem, 'trackingState' | 'status' | 'finalFormType' | 'reopenHistory' | 'challanRecords'>): FIRTrackingState {
  // An invalid stored value (e.g. "ACTIVE" written by an importer) falls through
  // to the status-derived mapping instead of hiding the record.
  if (fir.trackingState && VALID_TRACKING_STATES.includes(fir.trackingState)) {
    return fir.trackingState;
  }

  const status = (fir.status || '').toUpperCase();
  const formType = (fir.finalFormType || '').toUpperCase();

  // If closed / cancelled / untraced -> COMPLETED
  if (
    status === 'CLOSURE_REPORT_FILED' ||
    status === 'UNTRACED' ||
    status === 'CANCELLED' ||
    status === 'QUASHED_BY_COURT' ||
    formType === 'CLOSURE' ||
    formType === 'UNTRACED' ||
    formType === 'CANCELLED'
  ) {
    return 'COMPLETED';
  }

  // If chargesheet filed in legacy data -> COMPLETED
  if (status === 'CHARGESHEET_FILED' || formType === 'CHARGESHEET') {
    return 'COMPLETED';
  }

  return 'PART_A_FRESH';
}
