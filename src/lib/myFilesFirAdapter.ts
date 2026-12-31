import type { FIRItem } from "@/types";
import type { MyFileOption } from "@/hooks/useMyFilesOptions";
import type { FirSelectOption } from "@/components/fir-workspace/SearchableFirSelect";

export const MY_FILE_VALUE_PREFIX = "my-file:";

export function isMyFileSelectValue(val: string): boolean {
  return String(val || "").startsWith(MY_FILE_VALUE_PREFIX);
}

export function myFileToSelectOption(item: MyFileOption): FirSelectOption {
  return {
    value: `${MY_FILE_VALUE_PREFIX}${item.id}`,
    label: item.firNumber,
    sublabel: item.notes ? `${item.notes} · ${item.fileName}` : item.fileName,
    searchText: `${item.firNumber} ${item.fileName} ${item.notes || ""} ${item.ownerName || ""}`,
    isMyFile: true,
  };
}

/**
 * Adapts a private PersonalFirFile metadata record into a lightweight FIRItem
 * shape so Investigation Workspace tools can generate/draft documents for it
 * without ever inserting it into FirRecord or affecting station pendency.
 */
export function myFileToFirStub(
  item: MyFileOption,
  user?: { name?: string | null; district?: string | null; stationName?: string | null; pno?: string | null } | null,
): FIRItem {
  const now = new Date().toISOString();
  return {
    id: `${MY_FILE_VALUE_PREFIX}${item.id}`,
    firNumber: item.firNumber,
    policeStation: user?.stationName || "",
    district: user?.district || "",
    complainantName: "",
    actsAndSections: "",
    registrationDate: now.split("T")[0],
    dateRegistered: now.split("T")[0],
    createdAt: now,
    updatedAt: now,
    status: "DRAFT",
    assignedIoName: user?.name || item.ownerName || "",
    assignedIoPno: user?.pno || "",
    briefFacts: item.notes || "",
    accusedDetails: [],
  } as unknown as FIRItem;
}
