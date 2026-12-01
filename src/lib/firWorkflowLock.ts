import type { AccusedPerson, FIRItem } from "@/types";

export const NEXT_FORM_SUBMITTED_MSG =
  "As the next form is already submitted, cannot fill this form.";

export const ARREST_ALREADY_FILLED_MSG =
  "Arrest Form (IIF-III) is already filled for this accused.";

export type FirFormStage = "IIF_II" | "IIF_III" | "IIF_IV";

export function isArrestFormSubmitted(fir?: FIRItem | null): boolean {
  if (!fir) return false;
  return Boolean(
    fir.accusedList?.some((a) => a.isArrested) ||
      fir.documents?.some((d: any) => d.documentType === "IIF_III")
  );
}

export function isPropertySeizureSubmitted(fir?: FIRItem | null): boolean {
  if (!fir) return false;
  return Boolean(
    (fir as any).seizureFormData ||
      fir.documents?.some(
        (d: any) =>
          d.documentType === "IIF_IV" ||
          d.title?.toLowerCase().includes("property seizure") ||
          d.fileName?.toLowerCase().includes("property_seizure")
      )
  );
}

export function isFinalFormSubmitted(fir?: FIRItem | null): boolean {
  if (!fir) return false;
  return Boolean(
    (fir.reports && fir.reports.length > 0) ||
      fir.finalFormType ||
      fir.mainStatus === "Chargesheet Filed" ||
      fir.mainStatus === "Closure Filed" ||
      fir.mainStatus === "Untraced" ||
      fir.mainStatus === "Cancelled"
  );
}

/**
 * Enforces forward-only progression across:
 * FIR -> Crime Detail (IIF-II) -> Arrest Form (IIF-III) -> Property Seizure (IIF-IV) -> Final Form (IIF-V)
 * Once a subsequent form is submitted, any previous form is locked.
 */
export function isPreviousFormLocked(
  fir: FIRItem | null | undefined,
  stage: FirFormStage
): boolean {
  if (!fir) return false;
  if (stage === "IIF_II") {
    return (
      isArrestFormSubmitted(fir) ||
      isPropertySeizureSubmitted(fir) ||
      isFinalFormSubmitted(fir)
    );
  }
  if (stage === "IIF_III") {
    return isPropertySeizureSubmitted(fir) || isFinalFormSubmitted(fir);
  }
  if (stage === "IIF_IV") {
    return isFinalFormSubmitted(fir);
  }
  return false;
}

export function isAccusedArrestFilled(
  fir: FIRItem | null | undefined,
  acc: AccusedPerson | undefined,
  idx = 0
): boolean {
  if (!fir || !acc) return false;
  const accId = acc.id || `acc_${idx}`;
  return Boolean(
    acc.isArrested ||
      fir.documents?.some(
        (d: any) =>
          d.documentType === "IIF_III" &&
          (d.arrestAccusedId === accId || (acc.id && d.arrestAccusedId === acc.id))
      )
  );
}
