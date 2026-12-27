import type {FIRItem} from "@/types";
import { resolveFirBriefFacts } from "@/lib/briefFactsExtractor";
import {recordedCalendarDate} from "@/lib/dataIntegrity";
import { stationStaffService } from "./stationStaffService";
import { isComplaintResolved } from "@/lib/complaintIntegrity";
import type { IgpBriefing } from "@/lib/igpTemplate";
import {
  CrimeSitrepData,
  WeeklyCrimeDiaryData,
  SitrepFirEntry,
  SitrepHeadCount,
  SitrepArrestEntry,
  SitrepRecoveryEntry,
  SitrepSectionModification,
  SitrepDisposalEntry,
  SitrepReopenedCase,
  SitrepRukkaEntry,
  SitrepUploadSummary,
  UiCasePartA,
  PartialChallanCase,
  UnderCheckingChallan,
  PendingComplaint05P,
  AdampataFile,
  Parcha12StatePending,
  SavedReportEntry,
} from "@/types/reports";
import { firService } from "./firService";
import { ComplaintService } from "./complaintService";
import { GeneralDiaryService } from "./generalDiaryService";
import { RegistrationService } from "./registrationService";

// Calculate days between two dates
function getDaysDiff(dateStr: string): number {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return 0;
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
  } catch {
    return 0;
  }
}

// Determines age category for UI cases
function getAgeCategory(dateStr: string): UiCasePartA["ageCategory"] {
  const days = getDaysDiff(dateStr);
  if (days > 730) return "OVER TWO YEARS";
  if (days > 365) return "OVER ONE YEAR";
  if (days > 180) return "OVER SIX MONTHS";
  if (days > 90) return "OVER THREE MONTHS";
  return "UNDER THREE MONTHS";
}

// Helper to extract clean YYYY-MM-DD from various date formats
function parseToIsoDate(d: any): string {
  if (!d) return "";
  if (typeof d === "string") {
    const recorded=recordedCalendarDate(d);if(recorded)return recorded;
    const iso = d.match(/^(\d{4}-\d{2}-\d{2})/);
    if (iso) return iso[1];
    const slash = d.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (slash) return `${slash[3]}-${slash[2]}-${slash[1]}`;
    const hyphen = d.match(/^(\d{2})-(\d{2})-(\d{4})/);
    if (hyphen) return `${hyphen[3]}-${hyphen[2]}-${hyphen[1]}`;
  }
  try {
    const dt = new Date(d);
    if (!isNaN(dt.getTime())) return dt.toISOString().split("T")[0];
  } catch {}
  return "";
}

// Computes previous day in YYYY-MM-DD
function computePreviousDayIso(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().split("T")[0];
}

// Formats YYYY-MM-DD into DD/MM/YYYY
export function formatDisplayDateIn(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return isoDate;
}

// Removes duplicate leading "PS " / "P.S. " prefix when rendering "P.S: <name>"
function cleanPsName(raw?: string | null): string {
  return String(raw || "")
    .trim()
    .replace(/^(?:P\.?\s*S\.?\s*[:\-]?\s*)+/i, "")
    .trim() || "--";
}

// Extracts only the core FIR number (no "FIR/" prefix, no "/YYYY" year suffix)
function cleanFirNo(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (!s) return "--";
  const m = s.match(/^(?:FIR\s*[/\-]?\s*)?0*(\d+)(?:\s*[/\-]\s*\d{4})?$/i);
  if (m) return m[1];
  return s.replace(/^(?:FIR\s*[/\-]\s*)+/i, "").replace(/\s*[/\-]\s*\d{4}$/, "").replace(/^0+(?=\d)/, "").trim() || s;
}

// Converts verbose Act & Section text into compact official SITREP U/S format (e.g. "305 BNS, 281 BNS")
function formatShortUs(raw?: string | null): string {
  const text = String(raw || "").trim();
  if (!text) return "--";
  const actShort = (actName: string): string => {
    const a = actName.trim();
    const paren = a.match(/\(([A-Z0-9/\s.-]{2,12})\)/);
    if (paren) return paren[1].trim();
    if (/bhartiya|bharatiya.*nyaya.*sanhita/i.test(a)) return "BNS";
    if (/indian\s+penal\s+code|\bipc\b/i.test(a)) return "IPC";
    if (/information\s+technology|\bit\s+act/i.test(a)) return "IT Act";
    if (/\bndps\b/i.test(a)) return "NDPS Act";
    if (/\barms\s+act/i.test(a)) return "Arms Act";
    if (/\bpocso\b/i.test(a)) return "POCSO Act";
    if (/sc\/?st/i.test(a)) return "SC/ST Act";
    if (/excise/i.test(a)) return "Excise Act";
    if (/gambling/i.test(a)) return "Gambling Act";
    if (/motor\s+vehicle|\bmv\s+act/i.test(a)) return "MV Act";
    return a.replace(/,?\s*\d{4}$/, "").trim();
  };
  const parts = text.split(/[;|]+/).map((p) => p.trim()).filter(Boolean);
  const formatted = parts.map((part) => {
    const colonMatch = part.match(/^(.+?)\s*:\s*(.+)$/);
    if (colonMatch) {
      const short = actShort(colonMatch[1]);
      const secs = colonMatch[2].replace(/\b(?:Section|Sec\.?|U\/S)\s*/gi, "").trim();
      return `${secs} ${short}`.trim();
    }
    return part;
  });
  return formatted.join(", ") || text;
}

// Formats date + optional time as DD/MM/YYYY HH:mm:ss (or DD/MM/YYYY-HH:mm:ss when sep="-")
function formatSitrepDateTime(dateVal?: string | null, timeVal?: string | null, sep = " "): string {
  const iso = parseToIsoDate(dateVal);
  if (!iso) return "--";
  const dmy = formatDisplayDateIn(iso);
  let t = String(timeVal || "").trim();
  if (!t && typeof dateVal === "string") {
    const tm = dateVal.match(/(\d{1,2}:\d{2}(?::\d{2})?)/);
    if (tm) t = tm[1];
  }
  if (!t) return dmy;
  const parts = t.replace(/\s*(?:hrs?|AM|PM)$/i, "").trim().split(":");
  if (parts.length >= 2) {
    const hh = parts[0].padStart(2, "0");
    const mm = parts[1].padStart(2, "0");
    const ss = (parts[2] || "00").padStart(2, "0");
    return `${dmy}${sep}${hh}:${mm}:${ss}`;
  }
  return `${dmy}${sep}${t}`;
}

// Formats property amount as "93,000.00" (or "Nil")
function formatPropertyAmount(raw: unknown): string {
  if (raw === undefined || raw === null) return "Nil";
  const str = String(raw).replace(/[₹,\s/-]/g, "").trim();
  if (!str) return "Nil";
  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0) return "Nil";
  return num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatRankLabel(rank?: string | null): string {
  const r = String(rank || "").trim().toUpperCase();
  if (!r) return "";
  if (r === "HEAD_CONSTABLE" || r === "HC") return "HC (Head Constable)";
  if (r === "ASSISTANT_SUB_INSPECTOR" || r === "ASI") return "ASI";
  if (r === "SUB_INSPECTOR" || r === "SI") return "SI";
  if (r === "INSPECTOR" || r === "INSP") return "INSP";
  if (r === "CONSTABLE" || r === "CT") return "Constable";
  if (r === "DSP" || r === "DSP_SUBDIV") return "DSP";
  if (r === "ASP") return "ASP";
  if (r === "SP" || r === "SP_DISTRICT") return "SP";
  return rank!.trim().replace(/_/g, " ");
}

type OfficerContact = { id: string; name: string; rank: string; mobile: string };

function resolveIoInfo(
  f: any,
  officersById: Map<string, OfficerContact>,
  officersByName: Map<string, OfficerContact>,
): { nameRank: string; mobile: string; combined: string } {
  const idKey = String(f.assignedIoId || f.actionTakenData?.investigationOfficerId || "").trim();
  const rawName = String(
    f.actionTakenData?.investigationOfficerName || f.assignedIoName || f.ioName || "",
  ).trim();
  const nameKey = rawName.toLowerCase();
  const matched =
    (idKey ? officersById.get(idKey) : undefined) ||
    (nameKey ? officersByName.get(nameKey) : undefined);

  const name = rawName || matched?.name || "";
  const rank = formatRankLabel(
    f.actionTakenData?.investigationOfficerRank || f.assignedIoRank || f.ioRank || matched?.rank,
  );
  const mobile = String(
    f.actionTakenData?.investigationOfficerMobile ||
      f.assignedIoMobile ||
      f.assignedIoPhone ||
      f.ioMobile ||
      f.ioPhone ||
      matched?.mobile ||
      "",
  ).trim();

  const nameRank = name
    ? rank && !name.toUpperCase().startsWith(rank.split(" ")[0].toUpperCase())
      ? `${rank} ${name}`
      : name
    : "--";
  const mobileDisplay = mobile || "--";
  const combined = nameRank === "--"
    ? "--"
    : `${nameRank}${mobile ? ` (Mob: ${mobile})` : ""}`;
  return { nameRank, mobile: mobileDisplay, combined };
}

export const ReportsService = {
  // Maximum allowed date for SITREP selection (cannot exceed today or latest record date)
  getLatestAllowedDate: (): string => {
    const allFirs = firService.getAllFirs();
    let maxDate = "";
    allFirs.forEach((f) => {
      const d1 = parseToIsoDate(f.firDate);
      if (d1 && d1 > maxDate) maxDate = d1;
      const d2 = parseToIsoDate(f.createdAt);
      if (d2 && d2 > maxDate) maxDate = d2;
    });
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    const todayIso = `${y}-${m}-${d}`;
    return todayIso;
  },

  // 1. DYNAMIC CRIME SITREP (Strict 24-hr audit of the back day of latest date)
  getCrimeSitrep: async (filterDate?: string, filterStation?: string, district?: string): Promise<CrimeSitrepData> => {
    const activeDistrict = (district || "Panipat").toUpperCase();

    const allFirs = firService.getAllFirs();
    const allGd = await GeneralDiaryService.getEntries();
    const maxAllowed = ReportsService.getLatestAllowedDate();

    // Determine reference date (Report Date)
    let latestDate = filterDate ? parseToIsoDate(filterDate) : "";
    // User constraint: Report date cannot exceed latest date
    if (latestDate && latestDate > maxAllowed) {
      latestDate = maxAllowed;
    }
    if (!latestDate) {
      // By default use latest allowed date (cannot exceed today or latest record date)
      latestDate = maxAllowed;
    }

    // STRICT RULE: When Report Date is selected, automatically set cutoff to previous day (up to midnight 24hrs)
    // and strictly audit that back day's data
    const targetAuditDate = computePreviousDayIso(latestDate);
    const reportDisplayDate = formatDisplayDateIn(latestDate);
    const auditDisplayDate = formatDisplayDateIn(targetAuditDate);

    const scopedFirs = allFirs.filter(f => f.district?.trim().toLowerCase() === activeDistrict.toLowerCase() && (!filterStation || filterStation === "ALL" || f.policeStation?.trim().toLowerCase() === filterStation.trim().toLowerCase()));
    // Filter FIRs strictly registered within the 24-hour window of targetAuditDate (00:00:00 to 23:59:59)
    let matchedFirs = scopedFirs.filter((f: any) => {
      const fDate = parseToIsoDate(f.firDate) || parseToIsoDate(f.createdAt);
      const isTargetDay = fDate === targetAuditDate;
      const isDistrictMatch =
        !f.district ||
        f.district.toUpperCase().includes(activeDistrict) ||
        activeDistrict.includes(f.district.toUpperCase());
      return isTargetDay && isDistrictMatch;
    });

    // Hydrate full FIR details for matched day's summary rows so briefFacts/incidentDetails,
    // accusedList, propertiesList & IO details are present even without opening the FIR page first.
    if (typeof window !== "undefined" && matchedFirs.length > 0) {
      matchedFirs = await Promise.all(
        matchedFirs.map(async (f: any) => {
          const needsHydration =
            Boolean(f?._isSummary) ||
            (!f?.briefFacts && !f?.firContentText && !f?.incidentDetails);
          if (!needsHydration || !f?.id) return f;
          try {
            const res = await fetch(
              `/api/fir/records/${encodeURIComponent(String(f.id))}`,
              { cache: "no-store" }
            );
            if (!res.ok) return f;
            const json = await res.json();
            return json?.record ? { ...f, ...json.record, _isSummary: false } : f;
          } catch {
            return f;
          }
        })
      );
    }

    // Fetch active officer contacts (read-only) so IO name/rank/mobile resolve even if not embedded on the FIR
    const officersById = new Map<string, OfficerContact>();
    const officersByName = new Map<string, OfficerContact>();
    if (typeof window !== "undefined") {
      try {
        const res = await fetch("/api/reports/officers", { cache: "no-store" });
        if (res.ok) {
          const json = await res.json();
          for (const o of Array.isArray(json?.officers) ? json.officers : []) {
            const entry: OfficerContact = {
              id: String(o.id || "").trim(),
              name: String(o.name || "").trim(),
              rank: String(o.rank || "").trim(),
              mobile: String(o.mobile || "").trim(),
            };
            if (entry.id) officersById.set(entry.id, entry);
            if (entry.name) officersByName.set(entry.name.toLowerCase(), entry);
          }
        }
      } catch {
        // Ignore lookup errors and fall back to fields embedded on FIR record
      }
    }

    // Convert real FIRs into SITREP format
    const firEntries: SitrepFirEntry[] = matchedFirs.map((f: any, idx: number) => {
      const rawPropAmt = f.totalPropertyEstimatedValue || f.stolenPropertyDetails?.totalValue;
      const propertyAmt = formatPropertyAmount(rawPropAmt);

      const cleanAddress = (addr?: string | null): string => {
        const s = String(addr || "").trim();
        if (!s || /^address on file$/i.test(s) || /^local$/i.test(s)) return "";
        return s;
      };
      const compAddr = cleanAddress(f.complainantAddress);
      const compParent = String(f.complainantFatherName || f.complainantHusbandName || f.complainantRelativeName || "").trim();
      const compRel = f.complainantHusbandName ? "W/O" : "S/O";
      const complainantText = f.complainantName
        ? `${f.complainantName}${compParent ? `  ${compRel} ${compParent}` : ""}${compAddr ? ` R/O ${compAddr}` : ""}`
        : "--";

      const victimAddr = cleanAddress(f.victimAddress || f.complainantAddress);
      const victimInfo = f.victimName
        ? `${f.victimName}${f.victimAge != null ? ` Age ${f.victimAge}` : ""}${f.victimFatherName ? ` ${f.victimFatherName}` : ""}${victimAddr ? ` R/O ${victimAddr}` : ""}`
        : f.victimType
        ? `${f.victimType}${victimAddr ? ` R/O ${victimAddr}` : ""}`
        : f.complainantName
        ? `${f.complainantName}${f.complainantAge != null ? ` Age ${f.complainantAge}` : ""}${compParent ? ` ${compParent}` : ""}${compAddr ? ` R/O ${compAddr}` : ""}`
        : "Victim";

      const accusedText =
        f.accusedList && f.accusedList.length > 0
          ? f.accusedList
              .map((a: any) =>
                `${a.name || "Unknown"}${a.fatherName ? ` S/O ${a.fatherName}` : ""}${a.address ? ` R/O ${a.address}` : ""}`.trim()
              )
              .join(", ")
          : "Nil";
      const hasSuspect =
        Boolean(f.accusedList?.some((a: any) => a.isSuspect)) ||
        /unknown|suspect|अज्ञात/i.test(accusedText);

      const io = resolveIoInfo(f, officersById, officersByName);
      const shortUs = formatShortUs(typeof f.actsAndSections === "string" ? f.actsAndSections : "");

      return {
        srNo: idx + 1,
        ps: cleanPsName(f.policeStation || "City Panipat"),
        head: f.categoryDisplay || f.majorAct || "General Crime",
        ipcSections: shortUs,
        firNo: cleanFirNo(f.firNumber || String(f.id)),
        dated: formatSitrepDateTime(f.firDate, f.firTime, " "),
        us: shortUs,
        complainant: complainantText,
        complainantMobile: f.complainantMobile || "--",
        victim: victimInfo,
        accused: accusedText,
        suspectedPersons: hasSuspect,
        occurrenceFrom: formatSitrepDateTime(f.incidentDateFrom, f.incidentTimeFrom, "-"),
        occurrenceTo: formatSitrepDateTime(f.incidentDateTo, f.incidentTimeTo, "-"),
        totalPropertyAmount: propertyAmt,
        placeOfOccurrence: f.incidentPlace || "--",
        briefFacts: resolveFirBriefFacts(f),
        reasonOfDelay: String(f.delayReason || f.reasonsForDelay || "").trim() || "NA",
        ioNameRank: io.nameRank,
        ioMobile: io.mobile,
      };
    });

    // 17 HEADS EXACTLY AS SPECIFIED IN THE POLICE SITREP AUDIT FORMAT:
    const specificHeads = [
      { srNo: 1, name: "Murder", check: (f: any) => new RegExp("(?:^|[^0-9])302(?![0-9])", "i").test(f.actsAndSections || "") || new RegExp("(?:^|[^0-9])103(?![0-9])", "i").test(f.actsAndSections || "") },
      { srNo: 2, name: "Kidnapping", check: (f: any) => new RegExp("(?:^|[^0-9])363(?![0-9])", "i").test(f.actsAndSections || "") || new RegExp("(?:^|[^0-9])137(?![0-9])", "i").test(f.actsAndSections || "") },
      { srNo: 3, name: "Abetment of Suicide", check: (f: any) => new RegExp("(?:^|[^0-9])306(?![0-9])", "i").test(f.actsAndSections || "") || new RegExp("(?:^|[^0-9])108(?![0-9])", "i").test(f.actsAndSections || "") },
      { srNo: 4, name: "Rape", check: (f: any) => new RegExp("(?:^|[^0-9])376(?![0-9])", "i").test(f.actsAndSections || "") || new RegExp("(?:^|[^0-9])64(?![0-9])", "i").test(f.actsAndSections || "") },
      { srNo: 5, name: "POCSO Act (Sec. 4/6)", check: (f: any) => f.actsAndSections?.toLowerCase().includes("pocso") },
      { srNo: 6, name: "Obstruction in Govt. duty", check: (f: any) => new RegExp("(?:^|[^0-9])353(?![0-9])", "i").test(f.actsAndSections || "") || new RegExp("(?:^|[^0-9])132(?![0-9])", "i").test(f.actsAndSections || "") },
      { srNo: 7, name: "Snatching", check: (f: any) => new RegExp("(?:^|[^0-9])379A(?![0-9])", "i").test(f.actsAndSections || "") || new RegExp("(?:^|[^0-9])304(?![0-9])", "i").test(f.actsAndSections || "") },
      { srNo: 8, name: "Robbery", check: (f: any) => new RegExp("(?:^|[^0-9])392(?![0-9])", "i").test(f.actsAndSections || "") || new RegExp("(?:^|[^0-9])309(?![0-9])", "i").test(f.actsAndSections || "") },
      { srNo: 9, name: "Dacoity", check: (f: any) => new RegExp("(?:^|[^0-9])395(?![0-9])", "i").test(f.actsAndSections || "") || new RegExp("(?:^|[^0-9])310(?![0-9])", "i").test(f.actsAndSections || "") },
      { srNo: 10, name: "Economic Offences", check: (f: any) => new RegExp("(?:^|[^0-9])420(?![0-9])", "i").test(f.actsAndSections || "") || new RegExp("(?:^|[^0-9])318(?![0-9])", "i").test(f.actsAndSections || "") },
      { srNo: 11, name: "SC/ST (POA) Act", check: (f: any) => f.actsAndSections?.toLowerCase().includes("sc/st") },
      { srNo: 12, name: "NDPS Act, 1985", check: (f: any) => f.actsAndSections?.toLowerCase().includes("ndps") },
      { srNo: 13, name: "HSGS Act, 2015", check: (f: any) => f.actsAndSections?.toLowerCase().includes("hsgs") },
    ];

    const heinousFirIds = new Set<string>();
    const section1HeadCounts: SitrepHeadCount[] = [];

    specificHeads.forEach((h) => {
      const hits = matchedFirs.filter(h.check);
      hits.forEach((f: any, idx: number) => {
        heinousFirIds.add(String(f.id || f.firNumber || `${h.srNo}-${idx}`));
      });
      section1HeadCounts.push({
        srNo: h.srNo,
        head: h.name,
        totalNumber: hits.length > 0 ? hits.length : "--",
      });
    });

    // Include FIRs explicitly marked heinous even if their section isn't in heads 1–13
    matchedFirs.forEach((f: any, idx: number) => {
      if (f.isHeinousCrime === true || f.isHeinous === true) {
        heinousFirIds.add(String(f.id || f.firNumber || `heinous-flag-${idx}`));
      }
    });

    // 14: Total Heinous Crime (ALL unique FIRs matching Heads 1–13 or flagged heinous)
    const totalHeinous = heinousFirIds.size;
    section1HeadCounts.push({
      srNo: 14,
      head: "Total Heinous Crime",
      totalNumber: totalHeinous > 0 ? totalHeinous : "--",
    });

    // 15: MV Theft
    const mvTheftHits = matchedFirs.filter(
      (f: any) => (new RegExp("(?:^|[^0-9])379(?![0-9])", "i").test(f.actsAndSections || "") || new RegExp("(?:^|[^0-9])303(?![0-9])", "i").test(f.actsAndSections || "")) && (f.category?.toLowerCase().includes("vehicle") || f.categoryDisplay?.toLowerCase().includes("vehicle") || f.briefFacts?.toLowerCase().includes("motorcycle") || f.briefFacts?.toLowerCase().includes("car"))
    );
    const mvTheftIds = new Set(mvTheftHits.map((f: any, idx: number) => String(f.id || f.firNumber || `mv-${idx}`)));
    const mvTheftCount = mvTheftIds.size;
    section1HeadCounts.push({
      srNo: 15,
      head: "MV Theft",
      totalNumber: mvTheftCount > 0 ? mvTheftCount : "--",
    });

    // 16: Other Crime (unique FIRs not counted under Heads 1–13 / heinous or MV Theft)
    const otherCrimeCount = matchedFirs.filter((f: any, idx: number) => {
      const key = String(f.id || f.firNumber || `other-${idx}`);
      return !heinousFirIds.has(key) && !mvTheftIds.has(key);
    }).length;
    section1HeadCounts.push({
      srNo: 16,
      head: "Other Crime",
      totalNumber: otherCrimeCount > 0 ? otherCrimeCount : "--",
    });

    // 17: Total Crime
    section1HeadCounts.push({
      srNo: 17,
      head: "Total Crime",
      totalNumber: matchedFirs.length > 0 ? matchedFirs.length : "--",
    });

    // Dynamic Arrests from actual FIR accused list (with alternate date field fallbacks)
    const arrests: SitrepArrestEntry[] = [];
    let undatedArrestsCount = 0;
    scopedFirs.forEach((f: any) => {
      if (f.accusedList && Array.isArray(f.accusedList)) {
        f.accusedList.forEach((acc: any) => {
          const isArrested = Boolean(acc.isArrested || acc.custodyStatus === "ARRESTED");
          const rawArrestDate = acc.arrestDate || acc.arrestDateTime || acc.dateOfArrest;
          const parsedArrestDate = parseToIsoDate(rawArrestDate);
          if (!parsedArrestDate) {
            if (isArrested) undatedArrestsCount += 1;
            return;
          }
          if (parsedArrestDate === targetAuditDate) {
            const io = resolveIoInfo(f, officersById, officersByName);
            arrests.push({
              srNo: arrests.length + 1,
              gdNoArrestTime: `${acc.arrestGdNo || "--"}\n${acc.arrestTime || "--"}`,
              ps: cleanPsName(f.policeStation),
              firNoAndUs: `${cleanFirNo(f.firNumber)} u/s ${formatShortUs(f.actsAndSections || "BNS")}`,
              head: f.categoryDisplay || "Crime",
              firDate: formatSitrepDateTime(f.firDate, "", " ") !== "--" ? formatDisplayDateIn(parseToIsoDate(f.firDate)) : auditDisplayDate,
              accusedDetails: `${acc.name}${acc.alias ? ` @ ${acc.alias}` : ""}${acc.age ? ` (${acc.age})` : ""}${acc.fatherName ? ` S/o ${acc.fatherName}` : ""}${acc.address ? ` R/o ${acc.address}` : ""}`,
              ioDetails: io.combined,
            });
          }
        });
      }
    });

    // Dynamic Recoveries from actual FIR property seizures (with alternate date field fallbacks)
    const recoveries: SitrepRecoveryEntry[] = [];
    let undatedRecoveriesCount = 0;
    scopedFirs.forEach((f: any) => {
      if (f.propertiesList && Array.isArray(f.propertiesList) && f.propertiesList.length > 0) {
        f.propertiesList.forEach((p: any) => {
          if (!/^(RECOVERED|SEIZED|RETURNED|RESTORED|DISPOSED)$/i.test(p.status || "")) return;
          const parsedRecoveryDate = parseToIsoDate(p.recoveredAt || p.recoveryDate || p.seizureDate || p.seizedAt);
          if (!parsedRecoveryDate) {
            undatedRecoveriesCount += 1;
            return;
          }
          if (parsedRecoveryDate !== targetAuditDate) return;
          const io = resolveIoInfo(f, officersById, officersByName);
          recoveries.push({
            srNo: recoveries.length + 1,
            gdNoRecoveryTime: `${f.gdNumber || "--"}\n--`,
            ps: cleanPsName(f.policeStation),
            firNoAndUs: `${cleanFirNo(f.firNumber)} u/s ${formatShortUs(f.actsAndSections)}`,
            head: f.categoryDisplay || "Property Offence",
            firDate: parseToIsoDate(f.firDate) ? formatDisplayDateIn(parseToIsoDate(f.firDate)) : auditDisplayDate,
            recoveredItems: `${p.propertyType || "Seized Property"}${p.brandOrMake ? ` (Make: ${p.brandOrMake})` : ""}${p.quantity ? ` Qty: ${p.quantity}` : ""}${p.estimatedValue ? ` Value: ₹ ${formatPropertyAmount(p.estimatedValue)}` : ""}`,
            ioDetails: io.combined,
          });
        });
      }
    });

    // Dynamic Section IV: Modifications of sections from recorded FIR sectionModificationHistory
    const modifications: SitrepSectionModification[] = [];
    scopedFirs.forEach((f: any) => {
      const history = Array.isArray(f.sectionModificationHistory) ? f.sectionModificationHistory : [];
      history.forEach((evt: any) => {
        if (parseToIsoDate(evt.dateOfModification) !== targetAuditDate) return;
        const io = resolveIoInfo(f, officersById, officersByName);
        modifications.push({
          srNo: modifications.length + 1,
          ps: cleanPsName(f.policeStation),
          firNo: cleanFirNo(f.firNumber || String(f.id)),
          firDate: parseToIsoDate(f.firDate) ? formatDisplayDateIn(parseToIsoDate(f.firDate)) : auditDisplayDate,
          originalSection: formatShortUs(evt.originalSection || "Nil"),
          sectionAdded: formatShortUs(evt.sectionAdded || "Nil"),
          sectionRemoved: formatShortUs(evt.sectionRemoved || "Nil"),
          head: f.categoryDisplay || f.majorAct || "General Crime",
          dateOfModification: evt.dateOfModification || auditDisplayDate,
          ioDetails: io.combined,
        });
      });
    });

    // Dynamic Disposals (Challans, Cancellations, Untraced) from actual status
    const completeChallans: SitrepDisposalEntry[] = [];
    const partialChallans: SitrepDisposalEntry[] = [];
    const cancellations: SitrepDisposalEntry[] = [];
    const untraced: SitrepDisposalEntry[] = [];

    const disposals=scopedFirs.flatMap(f=>{
      const events=(f.completionHistory || []).filter(event=>parseToIsoDate(event.completedAt)===targetAuditDate);
      if(events.length)return events.map(event=>({...f,status:(event.completionType==='CHARGESHEET'?'CHARGESHEET_FILED':event.completionType==='CLOSURE'?'CLOSURE_REPORT_FILED':event.completionType) as FIRItem['status'],mainStatus:undefined,finalFormDate:event.completedAt}));
      return parseToIsoDate(f.finalFormDate)===targetAuditDate?[f]:[];
    });
    disposals.forEach((f: any) => {
      const io = resolveIoInfo(f, officersById, officersByName);
      const dispFirDate = parseToIsoDate(f.firDate) ? formatDisplayDateIn(parseToIsoDate(f.firDate)) : auditDisplayDate;
      if (f.status === "CHARGESHEET_FILED" || f.mainStatus === "Chargesheet Filed" || f.mainStatus === "Challan Submitted") {
        completeChallans.push({
          srNo: completeChallans.length + 1,
          ps: cleanPsName(f.policeStation),
          firNo: `${cleanFirNo(f.firNumber)} u/s ${formatShortUs(f.actsAndSections)}`,
          firDate: dispFirDate,
          head: f.categoryDisplay || "General",
          accusedArrested: f.accusedList?.filter((a:any)=>a.isArrested || a.custodyStatus === "ARRESTED").length || 0,
          type: "Fresh",
          ioDetails: io.combined,
        });
      } else if (f.status === "CANCELLED" || f.mainStatus === "Cancelled") {
        cancellations.push({
          srNo: cancellations.length + 1,
          ps: cleanPsName(f.policeStation),
          firNo: cleanFirNo(f.firNumber),
          firDate: dispFirDate,
          head: f.categoryDisplay || "General",
          reason: f.cancellationReason || "Not recorded",
          ioDetails: io.combined,
        });
      } else if (f.status === "UNTRACED" || f.mainStatus === "Untraced") {
        untraced.push({
          srNo: untraced.length + 1,
          ps: cleanPsName(f.policeStation),
          firNo: cleanFirNo(f.firNumber),
          firDate: dispFirDate,
          head: f.categoryDisplay || "General",
          byName: "No",
          propertyStolenOrInvolved: formatPropertyAmount(f.totalPropertyEstimatedValue),
          ioDetails: io.combined,
        });
      }
    });

    scopedFirs.forEach(f=>{for(const challan of f.challanRecords || []){
      if(challan.challanMode !== 'PARTIAL' || !challan.submittedToCourt || parseToIsoDate(challan.courtSubmittedAt)!==targetAuditDate)continue;
      const io = resolveIoInfo(f, officersById, officersByName);
      partialChallans.push({srNo:partialChallans.length+1,ps:cleanPsName(f.policeStation),firNo:cleanFirNo(f.firNumber),firDate:parseToIsoDate(f.firDate)?formatDisplayDateIn(parseToIsoDate(f.firDate)):f.firDate,head:f.categoryDisplay || '',type:challan.challanType==='SUPPLEMENTARY'?'Supplementary':'Fresh',reasonOfPartialChallan:challan.briefFacts || 'Not recorded',ioDetails:io.combined});
    }});
    const reopenedCases:SitrepReopenedCase[]=scopedFirs.flatMap(f=>(f.reopenHistory || []).filter(event=>parseToIsoDate(event.reopenedAt)===targetAuditDate).map(event=>{const io = resolveIoInfo(f, officersById, officersByName); return {srNo:0,ps:cleanPsName(f.policeStation),firNo:cleanFirNo(f.firNumber),firDate:parseToIsoDate(f.firDate)?formatDisplayDateIn(parseToIsoDate(f.firDate)):f.firDate,head:f.categoryDisplay || '',dateOfLastIif5:'Not recorded',typeOfLastIif5:event.priorCompletionReason || 'Not recorded',dateOfReopening:parseToIsoDate(event.reopenedAt)?formatDisplayDateIn(parseToIsoDate(event.reopenedAt)):event.reopenedAt,reasonOfReopening:event.reason,ioDetails:event.assignedIoName || io.combined};})).map((event,i)=>({...event,srNo:i+1}));

    // Dynamic Rukkas from General Diary strictly on targetAuditDate (24 hrs)
    const rukkas: SitrepRukkaEntry[] = [];
    allGd.forEach((gd) => {
      const gDate = parseToIsoDate(gd.activityDateTime) || parseToIsoDate(gd.officialCreationTimestamp);
      if (gDate !== targetAuditDate) return;
      const gDist = gd.district || "";
      if (gDist && !gDist.toUpperCase().includes(activeDistrict) && !activeDistrict.includes(gDist.toUpperCase())) {
        return;
      }
      if (filterStation && filterStation !== "ALL" && gd.policeStation !== filterStation) return;
      const subject = gd.subject || "";
      const narrative = gd.narrative || "";
      const typeCode = gd.typeCode || "";
      if (
        typeCode.includes("HOSPITAL") ||
        typeCode.includes("RUKKA") ||
        subject.toLowerCase().includes("rukka") ||
        subject.toLowerCase().includes("hospital") ||
        subject.toLowerCase().includes("रुक्का") ||
        narrative.toLowerCase().includes("रुक्का")
      ) {
        rukkas.push({
          srNo: rukkas.length + 1,
          ps: gd.policeStation || "--",
          patientDetails: subject,
          rukkaIdHospital: `${gd.gdNumber}`,
          briefDetails: narrative.slice(0, 150),
        });
      }
    });

    // Dynamic Upload Summaries by Police Station from PostgreSQL PoliceUnit (any district)
    let districtStations: string[] = [];
    if (typeof window !== "undefined") {
      try {
        const res = await fetch(
          `/api/reports/stations?district=${encodeURIComponent(activeDistrict)}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json?.stations)) {
            districtStations = json.stations
              .map((s: unknown) => String(s || "").trim())
              .filter(Boolean);
          }
        }
      } catch {
        // Fallback to stations observed in scoped FIRs below
      }
    }

    if (filterStation && filterStation !== "ALL") {
      districtStations = [filterStation.trim()];
    }

    const stationMap: Record<string, number> = {};
    districtStations.forEach((ps) => {
      stationMap[ps] = 0;
    });
    // Also include any station seen in scoped FIRs so nothing is dropped
    scopedFirs.forEach((f: any) => {
      const ps = String(f.policeStation || "").trim();
      if (ps && !(ps in stationMap)) stationMap[ps] = 0;
    });
    matchedFirs.forEach((f: any) => {
      const ps = String(f.policeStation || "").trim() || "Unspecified Station";
      stationMap[ps] = (stationMap[ps] || 0) + 1;
    });

    const uploadSummaries: SitrepUploadSummary[] = Object.keys(stationMap)
      .sort((a, b) => a.localeCompare(b))
      .map((ps) => {
        const count = stationMap[ps];
        return {
          ps,
          registeredPreviousDay: count,
          uploadedCitizenPortal: matchedFirs.filter(f => f.policeStation === ps && f.cmsSyncStatus === "SYNCED").length,
          notUploadedCitizenPortal: matchedFirs.filter(f => f.policeStation === ps && f.cmsSyncStatus !== "SYNCED").length,
        };
      });

    const warnings: string[] = [
      "Arrest, recovery and disposal tables use recorded event dates, including older FIRs. Undated events are excluded; empty sections do not certify NIL. Upload totals reflect saved sync status only.",
    ];
    if (undatedArrestsCount > 0 || undatedRecoveriesCount > 0) {
      warnings.push(
        `Skipped undated records: ${undatedArrestsCount} arrest(s), ${undatedRecoveriesCount} recovery/seizure item(s) missing an event date.`
      );
    }

    // Dynamic Section VII: Submission of Final Reports (IIF-5) u/s 173 CrPC in Court
    const finalReportSubmissions: Array<{
      srNo: number;
      ps: string;
      firNo: string;
      firDate: string;
      dateOfIif5: string;
      dateOfSubmissionInCourt: string;
      nameOfCourt: string;
    }> = [];
    scopedFirs.forEach((f: any) => {
      for (const challan of f.challanRecords || []) {
        if (!challan.submittedToCourt) continue;
        const subIso = parseToIsoDate(challan.courtSubmittedAt);
        if (subIso !== targetAuditDate) continue;
        finalReportSubmissions.push({
          srNo: finalReportSubmissions.length + 1,
          ps: f.policeStation || "--",
          firNo: `${f.firNumber} u/s ${f.actsAndSections || "--"}`,
          firDate: f.firDate || auditDisplayDate,
          dateOfIif5: challan.createdAt ? formatDisplayDateIn(parseToIsoDate(challan.createdAt)) : auditDisplayDate,
          dateOfSubmissionInCourt: formatDisplayDateIn(subIso),
          nameOfCourt: challan.courtName || f.courtName || "--",
        });
      }
    });

    // Dynamic Section IX: Unnatural Deaths on targetAuditDate from General Diary
    const unnaturalDeaths: Array<{
      srNo: number;
      gdNoTime: string;
      ps: string;
      bodyDetails: string;
      conditionOfDeadBody: string;
      detailsOfInjuries: string;
      postMortemExamination: string;
      ioDetails: string;
    }> = [];
    allGd.forEach((gd) => {
      const gDate = parseToIsoDate(gd.activityDateTime) || parseToIsoDate(gd.officialCreationTimestamp);
      if (gDate !== targetAuditDate) return;
      const gDist = gd.district || "";
      if (gDist && !gDist.toUpperCase().includes(activeDistrict) && !activeDistrict.includes(gDist.toUpperCase())) {
        return;
      }
      if (filterStation && filterStation !== "ALL" && gd.policeStation !== filterStation) return;
      const hay = `${gd.typeCode || ""} ${gd.subject || ""} ${gd.narrative || ""}`.toLowerCase();
      if (
        hay.includes("unnatural") ||
        hay.includes("dead body") ||
        hay.includes("inquest") ||
        hay.includes("174 crpc") ||
        hay.includes("194 bnss") ||
        hay.includes("मर्ग") ||
        hay.includes("अस्वाभाविक मृत्यु") ||
        hay.includes("शव")
      ) {
        const io = gd.entryForOfficer || gd.actualAuthor;
        unnaturalDeaths.push({
          srNo: unnaturalDeaths.length + 1,
          gdNoTime: `${gd.gdNumber || "--"}/${gd.activityDateTime ? String(gd.activityDateTime).slice(11, 19) : "--"}`,
          ps: gd.policeStation || "--",
          bodyDetails: (gd.subject || gd.narrative || "--").slice(0, 140),
          conditionOfDeadBody: "FOUND DEAD",
          detailsOfInjuries: "--",
          postMortemExamination: "--",
          ioDetails: io?.name ? `${io.name}${io.beltNumber ? `/${io.beltNumber}` : ""}${io.rank ? `/${io.rank}` : ""}` : "--",
        });
      }
    });

    return {
      dataQualityWarnings: warnings,
      id: `SITREP-${activeDistrict}-${latestDate}`,
      reportTitle: "CRIME SITREP",
      officeTitle: "Superintendent of Police",
      district: activeDistrict,
      reportDate: reportDisplayDate,
      auditDate: auditDisplayDate,
      cutoffTime: `Up to Midnight of ${auditDisplayDate}`,
      generatedDateTime: new Date().toLocaleString("en-IN"),
      controlRoomIncharge: `Inspector / Incharge Control Room, ${activeDistrict}`,
      officeLocation: `Office of the Superintendent of Police, ${activeDistrict}`,
      pageNumber: 1,
      totalPages: 18,
      section1HeadCounts,
      firEntries,
      arrests,
      recoveries,
      modifications,
      completeChallans,
      partialChallans,
      cancellations,
      untraced,
      reopenedCases,
      finalReportSubmissions,
      unnaturalDeaths,
      rukkas,
      uploadSummaries,
    };
  },

  // 2. DYNAMIC WEEKLY CRIME DIARY (100% computed from active station, officers, and cases)
  getWeeklyCrimeDiary: async (filterStation?: string, district?: string): Promise<WeeklyCrimeDiaryData> => {
    const activeStation = filterStation && filterStation !== "ALL" ? filterStation : "PS City Panipat";
    const activeDistrict = district || "Panipat";

    const allFirs = firService.getAllFirs().filter(f=>f.district?.toLowerCase()===activeDistrict.toLowerCase());
    const allComplaints = (await ComplaintService.getComplaints()).filter(c=>c.district?.toLowerCase()===activeDistrict.toLowerCase());
    const stationUsers = await stationStaffService
      .loadStationRoster(activeStation)
      .then((roster) => roster.members)
      .catch(() => stationStaffService.getStaffForStation(activeStation));

    const shoUser = stationUsers.find(u=>u.category === "SHO");
    const mhcUser = stationUsers.find(u=>u.category === "MHC");
    const dspUser = undefined;

    // Calculate dates for current week
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const dateRange = `${weekAgo.toLocaleDateString("en-IN")} TO ${now.toLocaleDateString("en-IN")}`;

    // Compute Staff Strength dynamically from station roster
    const staffStrength = {
      insp: stationUsers.filter((u) => /inspector/i.test(u.rank) && !/sub|assistant/i.test(u.rank)).length,
      siPsi: stationUsers.filter((u) => /sub.inspector/i.test(u.rank) && !/assistant/i.test(u.rank)).length,
      asiLasi: stationUsers.filter((u) => /assistant/i.test(u.rank)).length,
      hcLhc: stationUsers.filter((u) => /head constable/i.test(u.rank)).length,
      ehcCt: stationUsers.filter((u) => /^constable$/i.test(u.rank)).length,
      spo: 0,
      hgh: 0,
      hkrn: 0,
      total: stationUsers.length,
    };

    // Filter UI cases from actual website FIRs
    const stationFirs = allFirs.filter(
      (f) => !filterStation || filterStation === "ALL" || f.policeStation?.toLowerCase().includes(activeStation.toLowerCase())
    );

    const uiCasesPartA: UiCasePartA[] = stationFirs
      .filter((f) => f.status === "UNDER_INVESTIGATION" || !f.status || f.mainStatus === "Under Investigation")
      .map((f: any, idx: number) => {
        const arrestedCount = f.accusedList?.filter((a: any) => a.isArrested || a.custodyStatus === "ARRESTED").length || 0;
        const pendingCount = Math.max(0, (f.accusedList?.length || 0) - arrestedCount);

        return {
          srNo: idx + 1,
          firNo: f.firNumber || String(f.id),
          date: f.firDate || "--",
          us: f.actsAndSections || "BNS",
          head: f.categoryDisplay || "Crime Offence",
          amount: f.totalPropertyEstimatedValue ? String(f.totalPropertyEstimatedValue) : "Nil",
          placeOfOccurrence: f.incidentPlace || "--",
          briefFacts: resolveFirBriefFacts(f),
          noOfAccusedInFir: f.accusedList?.length || 0,
          noOfAccusedArrested: arrestedCount,
          noOfAccusedPendingArrest: pendingCount,
          ioNameMobile: f.actionTakenData?.investigationOfficerName
            ? `${f.actionTakenData.investigationOfficerName}${f.actionTakenData.investigationOfficerMobile ? ` (${f.actionTakenData.investigationOfficerMobile})` : ""}`
            : "--",
          actionTaken: f.actionTakenData?.briefDescription || (arrestedCount > 0 ? `${arrestedCount} Accused arrested` : "--"),
          pendingReason: f.pendingReason || (pendingCount > 0 ? "Arrest of pending accused" : "--"),
          ageCategory: getAgeCategory(f.firDate || ""),
        };
      });

    // Compute Status of Complaints 05-P from actual website complaints
    const pendingComplaints: PendingComplaint05P[] = allComplaints
      .filter((c) => !isComplaintResolved(c) && (!filterStation || filterStation === "ALL" || c.policeStation === activeStation))
      .map((c: any, idx: number) => ({
        srNo: idx + 1,
        psDiaryNo: `${c.complaintNumber || `CMP-${idx + 1}`}`,
        dateOfReceipt: c.createdAt ? new Date(c.createdAt).toLocaleDateString("en-IN") : "--",
        complainantNameMobile: `${c.complainantName}${c.complainantMobile ? ` (${c.complainantMobile})` : ""}`,
        ioNameMobile: c.assignedOfficerName || "--",
        officeDiaryNo: c.officeDiaryNo || "--",
        date: c.createdAt ? new Date(c.createdAt).toLocaleDateString("en-IN") : "--",
        cmsNo: c.status === "ENQUIRY_COMPLETED" ? "RESOLVED" : "PENDING",
      }));

    // 12 Parts Overview dynamically calculated from real numbers
    const part1to12Overview = [
      { part: "PART I", table: "156 (3) Cases / Zero FIR", remarks: "Not available — verified event data required" },
      {
        part: "PART II",
        table: "IIF-5 Filling details (Disposal this week)",
        remarks: `${stationFirs.filter((f) => f.status === "CHARGESHEET_FILED" && new Date(f.finalFormDate || "").getTime() >= weekAgo.getTime() && new Date(f.finalFormDate || "").getTime() <= now.getTime()).length} dated Challans, ${stationFirs.filter((f) => f.status === "UNTRACED" && new Date(f.finalFormDate || "").getTime() >= weekAgo.getTime() && new Date(f.finalFormDate || "").getTime() <= now.getTime()).length} dated Untraced`,
      },
      { part: "PART III", table: "Final Reports (IIF-5) u/s 173 CrPC dispatched", remarks: "Not available — verified event data required" },
      { part: "PART IV", table: "Submission of Final Reports in Court this week", remarks: "Not available — verified event data required" },
      { part: "PART V", table: "Cases reopened for investigation this week", remarks: "Not available — verified event data required" },
      { part: "PART VI", table: "Arrests made during this week", remarks: `${stationFirs.reduce((sum,f)=>sum+(f.accusedList || []).filter(a=>(a.isArrested || a.custodyStatus === "ARRESTED") && new Date(a.arrestDate || "").getTime() >= weekAgo.getTime() && new Date(a.arrestDate || "").getTime() <= now.getTime()).length,0)} dated arrests` },
      { part: "PART VII", table: "Recoveries made during this week", remarks: "Not available — verified event data required" },
      { part: "PART VIII", table: "List of Under Investigation cases (Part A)", remarks: `${uiCasesPartA.length} Active Cases` },
      { part: "PART IX", table: "List of UI cases (Part B) - IIF-5 filled once", remarks: "Not available — verified event data required" },
      { part: "PART X", table: "PO / Bail Jumpers / Parole Jumpers", remarks: "Not available — verified event data required" },
      { part: "PART XI", table: "Details of Gangs arrested this week", remarks: "Not available — verified event data required" },
      { part: "PART XII", table: "Miscellaneous (Preventive Action / Missing)", remarks: "Not available — verified event data required" },
    ];

    return {
      dataQualityWarnings:["Event counts include only dated records. Not available means data has not been verified, not NIL. Staff strength uses the station roster."],
      policeStation: activeStation.toUpperCase(),
      district: activeDistrict.toUpperCase(),
      dateRange,
      shoName: shoUser?.name || "--",
      shoPostedSince: "--",
      mhcName: mhcUser?.name || "--",
      mhcPostedSince: "--",
      soName: "Not recorded",
      soChargeSince: "--",
      staffStrength,
      vehicles: [],
      firCurrentYear: stationFirs.filter(f=>f.firYear===now.getFullYear()).length,
      firPrevYearSameTime: stationFirs.filter(f=>f.firYear===now.getFullYear()-1 && f.firDate.slice(5)<=now.toISOString().slice(5,10)).length,
      firPrevYearTotal: stationFirs.filter(f=>f.firYear===now.getFullYear()-1).length,
      firLastOneYearTotal: stationFirs.filter(f=>Date.parse(f.firDate)>=Date.now()-365*86400000).length,
      uiCasesPartACount: uiCasesPartA.length,
      uiCasesPartBCount: 0,
      preparedByName: mhcUser?.name || "--",
      preparedByDate: now.toLocaleDateString("en-IN"),
      part1to12Overview,
      untracedList: [],
      dispatchedFinalReports: [],
      uiCasesPartA,
      partialChallans: [],
      underCheckingChallans: [],
      pendingComplaints,
      adampataFiles: [],
      parcha12Pending: [
        { state: "Haryana", count: uiCasesPartA.length },
      ],
    };
  },

  // 3. DYNAMIC IGP MEETING PRESENTATION (Computed live from website cases)
  getIgpPresentationData: async (cutoff?: string, signal?: AbortSignal): Promise<IgpBriefing> => {
    const query = cutoff ? '?cutoff='+encodeURIComponent(cutoff) : '';
    const response = await fetch('/api/reports/igp-briefing'+query, {cache:'no-store', signal});
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'IGP report could not be loaded.');
    return data;
  },

  // In-memory fallback for saved reports across re-renders/environments
  _inMemorySavedReports: [] as SavedReportEntry[],

  // 4. SAVED REPORTS REPOSITORY & SP SITREP GENERATOR
  getSavedReports: async (): Promise<SavedReportEntry[]> => {
    let list: SavedReportEntry[] = [];
    if (typeof window !== "undefined") {
      try {
        const data = localStorage.getItem("cms_saved_reports_data");
        if (data) {
          list = JSON.parse(data);
        }
      } catch (err) {
        console.warn("Could not read localStorage for saved reports:", err);
      }
    }
    // Merge with in-memory store to prevent loss
    const map = new Map<string, SavedReportEntry>();
    list.forEach((r) => map.set(r.id, r));
    ReportsService._inMemorySavedReports.forEach((r) => map.set(r.id, r));
    const merged = Array.from(map.values()).sort((a, b) => {
      return (b.id || "").localeCompare(a.id || "");
    });
    ReportsService._inMemorySavedReports = merged;
    return merged;
  },

  saveReport: async (report: SavedReportEntry): Promise<void> => {
    try {
      ReportsService._inMemorySavedReports = [
        report,
        ...ReportsService._inMemorySavedReports.filter((r) => r.id !== report.id),
      ];
      if (typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem("cms_saved_reports_data");
          const existing: SavedReportEntry[] = raw ? JSON.parse(raw) : [];
          const updated = [report, ...existing.filter((r) => r.id !== report.id)];
          localStorage.setItem("cms_saved_reports_data", JSON.stringify(updated)); scheduleReportsPush(updated);
        } catch (storageErr) {
          console.warn("LocalStorage save error, fallback to in-memory store:", storageErr);
        }
        window.dispatchEvent(new CustomEvent("cms_saved_reports_updated", { detail: report }));
      }
    } catch (e) {
      console.error("Failed to save report", e);
    }
  },

  deleteSavedReport: async (id: string): Promise<void> => {
    try {
      ReportsService._inMemorySavedReports = ReportsService._inMemorySavedReports.filter((r) => r.id !== id);
      if (typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem("cms_saved_reports_data");
          const existing: SavedReportEntry[] = raw ? JSON.parse(raw) : [];
          const updated = existing.filter((r) => r.id !== id);
          localStorage.setItem("cms_saved_reports_data", JSON.stringify(updated)); scheduleReportsPush(updated);
        } catch (storageErr) {
          console.warn("LocalStorage delete error:", storageErr);
        }
        window.dispatchEvent(new CustomEvent("cms_saved_reports_updated", { detail: { id } }));
      }
    } catch (e) {
      console.error("Failed to delete report", e);
    }
  },

  generateAndSaveCrimeSitrep: async (district?: string, referenceDate?: string): Promise<SavedReportEntry> => {
    const activeDistrict = (district || "Panipat").toUpperCase();
    const sitrep = await ReportsService.getCrimeSitrep(referenceDate, undefined, activeDistrict);
    const reportId = `SITREP-${activeDistrict}-${Date.now().toString().slice(-6)}`;
    sitrep.id = reportId;

    const savedEntry: SavedReportEntry = {
      id: reportId,
      reportType: "CRIME_SITREP",
      reportTitle: "CRIME SITREP",
      district: activeDistrict,
      reportDate: sitrep.reportDate,
      cutoffTime: sitrep.cutoffTime,
      generatedByRole: "Superintendent of Police",
      generatedByName: `SP ${activeDistrict}`,
      generatedAt: new Date().toLocaleString("en-IN"),
      caseCount: sitrep.firEntries.length,
      data: sitrep,
    };

    await ReportsService.saveReport(savedEntry);
    return savedEntry;
  },
};



// ── PostgreSQL mirror for the saved-reports list ───────────────────────────
let reportsPushTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleReportsPush(reports: unknown[]): void {
  if (typeof window === "undefined") return;
  if (reportsPushTimer) clearTimeout(reportsPushTimer);
  reportsPushTimer = setTimeout(() => {
    reportsPushTimer = undefined;
    void fetch("/api/config/saved-reports", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reports }),
    }).catch(() => undefined);
  }, 800);
}

/** Pull the shared saved-reports list from PostgreSQL into the local cache. */
export async function syncSavedReportsFromDb(): Promise<unknown[] | null> {
  if (typeof window === "undefined") return null;
  try {
    const response = await fetch("/api/config/saved-reports", { cache: "no-store" });
    if (!response.ok) return null;
    const data = (await response.json()) as { reports?: unknown[] };
    const remote = Array.isArray(data.reports) ? data.reports : [];
    if (!remote.length) return null;
    window.localStorage.setItem("cms_saved_reports_data", JSON.stringify(remote));
    return remote;
  } catch {
    return null;
  }
}
