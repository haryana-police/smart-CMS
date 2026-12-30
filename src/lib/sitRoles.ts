/**
 * Role helpers for the Special Investigation Team (SIT) module. Kept free of
 * server imports so both the API and the browser components can use them.
 */
export const SIT_CREATOR_ROLES = [
  "DSP_SUBDIV",
  "SP_DISTRICT",
  "ASP_HQ",
  "ASP",
  "SP",
  "SUPER_ADMIN",
] as const;

export function isSitSeniorOfficer(user?: { role?: string | null } | null): boolean {
  const role = String(user?.role || "").trim().toUpperCase();
  return (SIT_CREATOR_ROLES as readonly string[]).includes(role);
}

export function canCreateSit(user?: { role?: string | null } | null): boolean {
  return isSitSeniorOfficer(user);
}

/**
 * Managing a SIT (edit / close / reopen / delete) is limited to its creator and
 * the Developer Admin (SUPER_ADMIN). Senior officers who did not create the SIT
 * keep read access only.
 */
export function canManageSit(
  user?: { id?: string | null; role?: string | null } | null,
  sit?: { createdById?: string | null } | null,
): boolean {
  if (!user) return false;
  if (String(user.role || "").trim().toUpperCase() === "SUPER_ADMIN") return true;
  return Boolean(sit?.createdById && user.id && sit.createdById === user.id);
}

/**
 * Strictly only the designated SIT Head may submit a formal progress report
 * to the senior officer (SIT creator).
 */
export function isSitHeadUser(
  user?: { id?: string | null } | null,
  members?: Array<{ userId?: string | null; isHead?: boolean | null }> | null,
): boolean {
  if (!user?.id || !Array.isArray(members)) return false;
  return members.some((member) => Boolean(member.isHead && member.userId && member.userId === user.id));
}

export function canAddSitNote(
  user?: { id?: string | null; role?: string | null } | null,
  sit?: {
    createdById?: string | null;
    status?: string | null;
    members?: Array<{ userId?: string | null; isHead?: boolean | null }> | null;
  } | null,
): boolean {
  if (!user?.id || !sit || sit.status === "CLOSED") return false;
  if (String(user.role || "").trim().toUpperCase() === "SUPER_ADMIN") return true;
  if (sit.createdById === user.id) return true;
  return Boolean(sit.members?.some((member) => member.userId && member.userId === user.id));
}

const DISTRICT_CODES: Record<string, string> = {
  AMBALA: "AMB",
  BHIWANI: "BWN",
  CHARKHI_DADRI: "CKD",
  FARIDABAD: "FBD",
  FATEHABAD: "FTB",
  GURUGRAM: "GGM",
  GURGAON: "GGM",
  HISAR: "HSR",
  JHAJJAR: "JJR",
  JIND: "JND",
  KAITHAL: "KTL",
  KARNAL: "KNL",
  KURUKSHETRA: "KKR",
  MAHENDRAGARH: "MGH",
  NUH: "NUH",
  MEWAT: "NUH",
  PALWAL: "PWL",
  PANCHKULA: "PKL",
  PANIPAT: "PNP",
  REWARI: "RWR",
  ROHTAK: "RTK",
  SIRSA: "SRS",
  SONIPAT: "SNP",
  YAMUNANAGAR: "YNR",
  TEST_DISTRICT: "TST",
};

export function getSitDistrictCode(district?: string | null): string {
  const raw = String(district || "").trim();
  if (!raw || raw.toLowerCase() === "all districts") return "HQ";
  const normalized = raw.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
  if (DISTRICT_CODES[normalized]) return DISTRICT_CODES[normalized];
  const letters = normalized.replace(/[^A-Z]/g, "");
  return (letters.slice(0, 3) || "HQ").toUpperCase();
}

export function getSitRoleCode(role?: string | null): string {
  const r = String(role || "").trim().toUpperCase();
  if (r === "SP_DISTRICT" || r === "SP") return "SP";
  if (r === "ASP_HQ" || r === "ASP") return "ASP";
  if (r === "DSP_SUBDIV" || r === "DSP") return "DSP";
  if (r === "SUPER_ADMIN") return "ADM";
  if (r === "SHO") return "SHO";
  return r.replace(/[^A-Z]/g, "").slice(0, 4) || "OFF";
}

export function buildSitPeriodKey(
  district: string | null | undefined,
  role: string | null | undefined,
  month: string,
  year: string,
): string {
  return `${getSitDistrictCode(district)}:${getSitRoleCode(role)}:${month}/${year}`;
}

export function formatSitNumber(
  sequence: number,
  month: string,
  year: string,
  district?: string | null,
  role?: string | null,
): string {
  return `SIT/${getSitDistrictCode(district)}/${getSitRoleCode(role)}/${String(sequence).padStart(3, "0")}/${month}/${year}`;
}

/**
 * Short user-facing display form of a SIT number:
 * `SIT/PNP/DSP/001/12/2026` -> `DSP/001/12/2026`.
 * Legacy numbers without district/role (`SIT/004/12/2026`) stay readable.
 */
export function formatSitDisplayNumber(sitNumber?: string | null): string {
  const raw = String(sitNumber || "").trim();
  const parts = raw.split("/");
  if (parts.length === 6 && parts[0].toUpperCase() === "SIT") {
    return `${parts[2]}/${parts[3]}/${parts[4]}/${parts[5]}`;
  }
  return raw;
}

/**
 * Auto-detect clubbed FIR ids mentioned inside free text (e.g. Case Diary note,
 * Final Report summary, or SIT Progress Report subject/summary).
 * Matches full FIR numbers (`FIR/0574/2026`) or numeric serial/year (`574/2026`).
 */
export function detectMentionedFirIds(
  text: string | null | undefined,
  candidates: Array<{ id: string; firNumber?: string | null }>,
): string[] {
  const haystack = String(text || "").toLowerCase();
  if (!haystack || !candidates.length) return [];
  const matched = new Set<string>();
  for (const fir of candidates) {
    const rawNo = String(fir.firNumber || "").trim();
    if (!rawNo) continue;
    const lowerNo = rawNo.toLowerCase();
    if (haystack.includes(lowerNo)) {
      matched.add(fir.id);
      continue;
    }
    const m = lowerNo.match(/(?:fir\/)?0*(\d+)\/(\d{4})/);
    if (m) {
      const serial = m[1];
      const year = m[2];
      const pattern = new RegExp(`(?:^|[^0-9])0*${serial}\\s*[/\\-]\\s*${year}(?:$|[^0-9])`);
      if (pattern.test(haystack)) {
        matched.add(fir.id);
      }
    }
  }
  return Array.from(matched);
}

/** Build a clean diff summary of FIR and member changes for AuditLog / Timeline. */
export function buildSitChangeDiff(
  previousFirs: Array<{ firId: string; firNumber: string | null }>,
  nextFirs: Array<{ firId: string; firNumber: string | null }>,
  previousMembers: Array<{
    userId: string | null;
    name: string;
    rank?: string | null;
    pno: string | null;
    policeStation?: string | null;
    isHead?: boolean | null;
  }>,
  nextMembers: Array<{
    userId: string | null;
    name: string;
    rank?: string | null;
    pno: string | null;
    policeStation?: string | null;
    isHead?: boolean | null;
  }>,
): {
  addedFirs: string[];
  removedFirs: string[];
  addedMembers: Array<{
    userId: string | null;
    name: string;
    rank: string | null;
    policeStation: string | null;
    isHead: boolean;
  }>;
  removedMembers: Array<{
    userId: string | null;
    name: string;
    rank: string | null;
    policeStation: string | null;
  }>;
  previousHeadName: string | null;
  previousHeadRank: string | null;
  previousHeadStation: string | null;
  nextHeadName: string | null;
  nextHeadRank: string | null;
  nextHeadStation: string | null;
  nextHeadUserId: string | null;
  headChanged: boolean;
} {
  const prevFirMap = new Map(previousFirs.map((f) => [f.firId, f.firNumber || f.firId]));
  const nextFirMap = new Map(nextFirs.map((f) => [f.firId, f.firNumber || f.firId]));

  const addedFirs = nextFirs.filter((f) => !prevFirMap.has(f.firId)).map((f) => f.firNumber || f.firId);
  const removedFirs = previousFirs.filter((f) => !nextFirMap.has(f.firId)).map((f) => f.firNumber || f.firId);

  const memberKey = (m: { userId: string | null; name: string; pno: string | null }) =>
    m.userId ? `u:${m.userId}` : `c:${m.name.trim().toLowerCase()}|${(m.pno || "").trim().toLowerCase()}`;

  const prevMemberKeys = new Set(previousMembers.map(memberKey));
  const nextMemberKeys = new Set(nextMembers.map(memberKey));

  const addedMembers = nextMembers
    .filter((m) => !prevMemberKeys.has(memberKey(m)))
    .map((m) => ({
      userId: m.userId,
      name: m.name,
      rank: m.rank || null,
      policeStation: m.policeStation || null,
      isHead: Boolean(m.isHead),
    }));
  const removedMembers = previousMembers
    .filter((m) => !nextMemberKeys.has(memberKey(m)))
    .map((m) => ({
      userId: m.userId,
      name: m.name,
      rank: m.rank || null,
      policeStation: m.policeStation || null,
    }));

  const prevHead = previousMembers.find((m) => m.isHead);
  const nextHead = nextMembers.find((m) => m.isHead);
  const prevHeadKey = prevHead ? memberKey(prevHead) : null;
  const nextHeadKey = nextHead ? memberKey(nextHead) : null;

  return {
    addedFirs,
    removedFirs,
    addedMembers,
    removedMembers,
    previousHeadName: prevHead?.name || null,
    previousHeadRank: prevHead?.rank || null,
    previousHeadStation: prevHead?.policeStation || null,
    nextHeadName: nextHead?.name || null,
    nextHeadRank: nextHead?.rank || null,
    nextHeadStation: nextHead?.policeStation || null,
    nextHeadUserId: nextHead?.userId || null,
    headChanged: prevHeadKey !== nextHeadKey,
  };
}
