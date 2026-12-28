export type PreventiveActionRecordStatus = "DRAFT" | "SUBMITTED";

export interface PreventiveActionAddress {
  houseNo: string;
  streetName: string;
  colony: string;
  villageTownCity: string;
  tehsil: string;
  country: string;
  state: string;
  district: string;
  policeStation: string;
  pincode: string;
}

export interface PreventiveActionActSection {
  id: string;
  actId: string;
  actName: string;
  section: string;
  sectionTitle?: string;
}

export interface PreventiveActionPetitioner {
  uid?: string;
  firstName: string;
  middleName?: string;
  lastName?: string;
  landlineNo?: string;
  mobileNo?: string;
  presentAddress: PreventiveActionAddress;
  sameAsPresent: boolean;
  permanentAddress: PreventiveActionAddress;
}

export interface PreventiveActionAccused {
  id: string;
  uid?: string;
  npr?: string;
  firstName: string;
  middleName?: string;
  lastName?: string;
  mobileNo?: string;
  landlineNo?: string;
  relationType?: string;
  relativeName?: string;
  category?: string;
  arrestDetail?: string;
  dob?: string;
  yearOfBirth?: string;
  ageYears?: string;
  ageMonths?: string;
  ageRangeFrom?: string;
  ageRangeTo?: string;
  presentAddress: PreventiveActionAddress;
  sameAsPresent: boolean;
  permanentAddress: PreventiveActionAddress;
}

export interface PreventiveActionWitness {
  id: string;
  uid?: string;
  firstName: string;
  middleName?: string;
  lastName?: string;
  emailId?: string;
  landlineNo?: string;
  mobileNo1?: string;
  mobileNo2?: string;
  relationType?: string;
  relativeName?: string;
  gender?: string;
  dob?: string;
  yearOfBirth?: string;
  ageYears?: string;
  ageMonths?: string;
  ageRangeFrom?: string;
  ageRangeTo?: string;
  presentAddress: PreventiveActionAddress;
  sameAsPresent: boolean;
  permanentAddress: PreventiveActionAddress;
}

export interface PreventiveActionSuretyId {
  id: string;
  idType: string;
  idNumber: string;
}

export interface PreventiveActionSurety {
  id: string;
  firstName: string;
  middleName?: string;
  lastName?: string;
  relationType: string;
  relativeName: string;
  presentAddress: PreventiveActionAddress;
  sameAsPresent: boolean;
  permanentAddress: PreventiveActionAddress;
  nationality?: string;
  idDocuments: PreventiveActionSuretyId[];
  suretyAmount: string;
}

export interface PreventiveActionAttachment {
  id: string;
  fileName: string;
  fileType: string;
  fileSubType: string;
  fileDescription?: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  uploadedAt: string;
}

export interface PreventiveActionRecord {
  id: string;
  /** Exact CCTNS format: 0001/2026 (assigned on submit; empty or DRAFT for unsaved drafts) */
  regNumber: string;
  regYear: number;
  sequence: number;
  status: PreventiveActionRecordStatus;

  // Station & Officer metadata
  state: string;
  district: string;
  policeStation: string;
  createdByOfficerId: string;
  createdByOfficerName: string;
  createdByRank: string;
  createdAt: string;
  updatedAt: string;
  submittedAt?: string;

  // Tab 1: Basic Info & Acts
  gdNumber: string;
  gdDate: string;
  gdTime: string;
  gdType?: string;
  sourceOfInformation: string;
  reportingDate: string;
  reportingTime: string;
  placeOfIncident: string;
  incidentDate: string;
  incidentTime: string;
  actsAndSections: PreventiveActionActSection[];

  // Tab 2: Parties
  hasPetitioner: boolean;
  petitioner?: PreventiveActionPetitioner | null;
  accusedList: PreventiveActionAccused[];
  witnessList: PreventiveActionWitness[];

  // Tab 3: Incident & Documents
  actionTaken: string;
  /** Label shown in UI: Follow-up Developments (u/s 137–143 BNSS / u/s 118–124 CrPC) */
  followUpDevelopments: string;
  executiveMagistrateName: string;
  courtName: string;
  orderDate: string;
  orderNo: string;
  sendForJudicialCustody: string;
  remarks: string;
  attachments: PreventiveActionAttachment[];
  /** Placed below Upload Files in UI */
  detailsOfIncident: string;

  // Tab 4: Surety Details
  suretyAvailable: boolean;
  suretyList: PreventiveActionSurety[];
}

export function createEmptyAddress(
  defaults?: Partial<Pick<PreventiveActionAddress, "state" | "district" | "policeStation">>
): PreventiveActionAddress {
  return {
    houseNo: "",
    streetName: "",
    colony: "",
    villageTownCity: "",
    tehsil: "",
    country: "India",
    state: defaults?.state || "Haryana",
    district: defaults?.district || "",
    policeStation: defaults?.policeStation || "",
    pincode: "",
  };
}

export function formatPersonFullName(p: {
  firstName?: string;
  middleName?: string;
  lastName?: string;
}): string {
  return [p.firstName, p.middleName, p.lastName].filter(Boolean).join(" ").trim();
}

export function formatAddressCompact(addr?: PreventiveActionAddress): string {
  if (!addr) return "";
  return [
    addr.houseNo,
    addr.streetName,
    addr.colony,
    addr.villageTownCity,
    addr.tehsil,
    addr.district,
    addr.state,
    addr.pincode,
  ]
    .filter((v) => v && v.trim())
    .join(", ");
}

export const PREVENTIVE_SOURCE_OPTIONS = [
  "ACS (H)",
  "ADGP (HR&Lit)",
  "ADGP L&O",
  "Anonymos/Informer/Tip/Source Report",
  "AWBI",
  "CBI",
  "Chief Secrectary (H)",
  "CID (H)",
  "Citizen Service Center",
  "Citizen/General Public",
  "CM Office",
  "CM WINDOW",
  "PM WINDOW",
  "Court",
  "CPs",
  "CVO (P) Haryana",
  "DC Office",
  "DCPs",
  "DGP Office",
  "Haryana Gau Seva Ayog",
  "Haryana Human Right Commission",
  "Haryana Minority Commission",
  "Haryana SC/ST Commission",
  "Haryana SCPCR",
  "Haryana Women Commission",
  "HSEnB",
  "HSNCB (H)",
  "IB",
  "IGP L&O",
  "LOKAYUKTA (H)",
  "MEA (GOI)",
  "MHA (GOI)",
  "Ministers-Speaker (Center/State)",
  "MP/MLA",
  "National Human Rights Commission",
  "National Minority Commission",
  "National SC / ST Commission",
  "National Women Commission",
  "NCPCR",
  "NCSK",
  "NIA",
  "Office of Army and Paramilitary",
  "Other Govt. Offices",
  "Other Police Stations",
  "Other State DGP",
  "Others",
  "Police Control Room",
  "President Office",
  "Prime minister office",
  "PRISON (H)",
  "Range Office - ADGP/IGP",
  "Samadhan Parakoshth",
  "SCB (H)",
  "SP Office",
  "SP/L&O",
  "SP/WS",
  "SPCA",
  "Suo-Moto (Newspaper/Social Media/Internet etc)",
  "SV&ACB (H)",
];

export const PREVENTIVE_RELATION_OPTIONS = [
  "Father",
  "Mother",
  "Husband",
  "Wife",
  "Brother",
  "Sister",
  "Son",
  "Daughter",
  "Other",
];

export const PREVENTIVE_CATEGORY_OPTIONS = [
  "General",
  "OBC",
  "SC",
  "ST",
  "Other",
];

export const PREVENTIVE_ID_TYPE_OPTIONS = [
  "Aadhaar Card",
  "Voter ID (EPIC)",
  "PAN Card",
  "Driving Licence",
  "Passport",
  "Ration Card",
  "Other",
];

export const PREVENTIVE_FILE_TYPE_OPTIONS = [
  "Documents",
  "Photograph",
  "Spot Memo / Site Plan",
  "Court / Magistrate Order",
  "Medical / MLC",
  "Other",
];

export const PREVENTIVE_FILE_SUBTYPE_OPTIONS: Record<string, string[]> = {
  Documents: ["Address Proof", "Identity Proof", "Complaint Copy", "GD Extract", "Witness Statement", "Other Document"],
  Photograph: ["Front View", "Lateral View", "Top View", "Spot Photograph", "Other Photo"],
  "Spot Memo / Site Plan": ["Spot Inspection Memo", "Rough Site Plan", "Other"],
  "Court / Magistrate Order": ["Show Cause Notice", "Binding Order", "Custody Warrant", "Other Order"],
  "Medical / MLC": ["MLC Report", "Medical Slip", "Other"],
  Other: ["Supporting Annexure", "Other"],
};

export const PREVENTIVE_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per file
