import type { AccusedPerson, FIRItem } from "@/types";

export const ARREST_ALREADY_FILLED_MSG =
  "Arrest Form (IIF-III) is already filled for this accused.";

// IIF forms (IIF-II, IIF-III, IIF-IV) have no order/prerequisite restriction:
// any of them can be opened and filled first or later. The only remaining
// guard here is the per-accused arrest-form duplicate check below.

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
