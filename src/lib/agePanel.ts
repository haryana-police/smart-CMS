export type AgePanelField =
  | "dateOfBirth"
  | "yearOfBirth"
  | "ageYears"
  | "ageMonths"
  | "ageRangeFrom"
  | "ageRangeTo";

export interface AgePanelValues {
  dateOfBirth: string;
  yearOfBirth: string;
  ageYears: string;
  ageMonths: string;
  ageRangeFrom: string;
  ageRangeTo: string;
}

function parseIsoDate(iso: string): Date | null {
  const match = String(iso || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return dt;
}

function calculateAgeFromDate(dob: Date, now: Date = new Date()): { years: number; months: number } | null {
  let years = now.getFullYear() - dob.getFullYear();
  let months = now.getMonth() - dob.getMonth();
  if (now.getDate() < dob.getDate()) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0 || years > 120) return null;
  return { years, months: Math.max(0, months) };
}

/**
 * Computes synchronized Age Panel fields whenever one field is edited.
 * Filling any one of Date of Birth, Year of Birth, Age (Year), or Age Range (From - To)
 * automatically populates the related columns.
 */
export function computeAgePanelUpdate(
  current: Partial<AgePanelValues>,
  field: AgePanelField,
  rawValue: string,
  now: Date = new Date()
): AgePanelValues {
  const next: AgePanelValues = {
    dateOfBirth: String(current.dateOfBirth || ""),
    yearOfBirth: String(current.yearOfBirth || ""),
    ageYears: String(current.ageYears || ""),
    ageMonths: String(current.ageMonths || ""),
    ageRangeFrom: String(current.ageRangeFrom || ""),
    ageRangeTo: String(current.ageRangeTo || ""),
  };

  const currentYear = now.getFullYear();

  if (field === "dateOfBirth") {
    next.dateOfBirth = rawValue;
    const dob = parseIsoDate(rawValue);
    if (dob) {
      next.yearOfBirth = String(dob.getFullYear());
      const age = calculateAgeFromDate(dob, now);
      if (age) {
        next.ageYears = String(age.years);
        next.ageMonths = String(age.months);
        next.ageRangeFrom = String(age.years);
        next.ageRangeTo = String(age.years);
      }
    }
    return next;
  }

  if (field === "yearOfBirth") {
    const clean = rawValue.replace(/\D/g, "").slice(0, 4);
    next.yearOfBirth = clean;
    if (clean.length === 4) {
      const birthYear = Number(clean);
      if (birthYear >= currentYear - 120 && birthYear <= currentYear) {
        const approxAge = currentYear - birthYear;
        next.ageYears = String(approxAge);
        next.ageRangeFrom = String(approxAge);
        next.ageRangeTo = String(approxAge);
        const existingDob = parseIsoDate(next.dateOfBirth);
        if (existingDob && existingDob.getFullYear() !== birthYear) {
          next.dateOfBirth = "";
        }
      }
    } else if (!clean) {
      next.dateOfBirth = "";
    }
    return next;
  }

  if (field === "ageYears") {
    const clean = rawValue.replace(/\D/g, "").slice(0, 3);
    next.ageYears = clean;
    if (!clean) {
      next.yearOfBirth = "";
      next.ageRangeFrom = "";
      next.ageRangeTo = "";
      next.dateOfBirth = "";
      return next;
    }
    const ageNum = Number(clean);
    if (ageNum >= 0 && ageNum <= 120) {
      const birthYear = currentYear - ageNum;
      next.yearOfBirth = String(birthYear);
      next.ageRangeFrom = String(ageNum);
      next.ageRangeTo = String(ageNum);
      const existingDob = parseIsoDate(next.dateOfBirth);
      if (existingDob) {
        const dobAge = calculateAgeFromDate(existingDob, now);
        if (!dobAge || dobAge.years !== ageNum) {
          next.dateOfBirth = "";
        }
      }
    }
    return next;
  }

  if (field === "ageMonths") {
    const clean = rawValue.replace(/\D/g, "").slice(0, 2);
    const num = clean ? Math.min(11, Number(clean)) : NaN;
    next.ageMonths = Number.isNaN(num) ? "" : String(num);
    if (!next.ageYears && !Number.isNaN(num) && num > 0) {
      next.ageYears = "0";
      next.yearOfBirth = String(currentYear);
      next.ageRangeFrom = "0";
      next.ageRangeTo = "0";
    }
    return next;
  }

  // ageRangeFrom or ageRangeTo
  const cleanRange = rawValue.replace(/\D/g, "").slice(0, 3);
  next[field] = cleanRange;

  const fromNum = next.ageRangeFrom ? Number(next.ageRangeFrom) : NaN;
  const toNum = next.ageRangeTo ? Number(next.ageRangeTo) : NaN;
  const validFrom = !Number.isNaN(fromNum) && fromNum >= 0 && fromNum <= 120;
  const validTo = !Number.isNaN(toNum) && toNum >= 0 && toNum <= 120;

  let derivedAge: number | null = null;
  if (validFrom && validTo) {
    derivedAge = fromNum <= toNum ? Math.round((fromNum + toNum) / 2) : fromNum;
  } else if (validFrom) {
    derivedAge = fromNum;
  } else if (validTo) {
    derivedAge = toNum;
  }

  if (derivedAge !== null) {
    next.ageYears = String(derivedAge);
    next.yearOfBirth = String(currentYear - derivedAge);
    const existingDob = parseIsoDate(next.dateOfBirth);
    if (existingDob) {
      const dobAge = calculateAgeFromDate(existingDob, now);
      if (!dobAge || dobAge.years !== derivedAge) {
        next.dateOfBirth = "";
      }
    }
  } else if (!next.ageRangeFrom && !next.ageRangeTo) {
    next.ageYears = "";
    next.yearOfBirth = "";
    next.dateOfBirth = "";
  }

  return next;
}
