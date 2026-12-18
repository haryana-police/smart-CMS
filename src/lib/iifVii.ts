export const appealTypes = ["Appeal Against Acquittal", "Appeal Against Sentence", "Appeal Against Enhancement of Sentence"];
export const appealOutcomes = [
  "Upheld on appeal", "Acquitted on appeal", "Sentence reduced on appeal", "Sentence increased on appeal",
  "Convicted on appeal against acquittal", "Upheld after revision", "Acquitted after revision",
  "Sentence reduced after revision", "Sentence increased after revision",
];
export const courtTypes = [
  "HIGH COURT",
  "DIST. & SESSIONS JUDGE",
  "ADDL. DIST. & SESSIONS JUDGE",
  "CHIEF JUDICIAL MAGISTRATE (CJM)",
  "ADDL. CHIEF JUDICIAL MAGISTRATE (ACJM)",
  "JUDICIAL MAGISTRATE 1ST CLASS",
  "JUDICIAL MAGISTRATE 2ND CLASS",
  "FAST TRACK COURTS",
  "FAMILY COURT JUDGE",
  "METROPOLITAN MAGISTRATE",
  "DESIGNATED COURTS",
  "EXECUTIVE MAGISTRATE",
  "COMMISSIONER OF POLICE",
  "JUVENILE COURT",
  "LOK ADALAT COURT",
  "LABOUR COURT",
  "MOBILE COURT",
];
export const punishmentTypes = [
  "FINE",
  "LIFE IMPRISONMENT",
  "LIFE IMPRISONMENT AND FINE",
  "DEATH",
  "DETAINED",
  "ADMONISHED",
  "BOND AND FINE",
  "BOND FOR GOOD BEHAVIOUR",
  "COMPOUNDED",
  "DEPORTED TO NATIVE COUNTRY",
  "EXTERNMENT",
  "EXTERNMENT AND BOND",
  "FORFEITURE OF BOND",
  "PROBATION FOR GOOD CONDUCT",
  "PROCLAMATION/ATTACHMENT/DISPOSAL OF PROPERTY",
  "ACQUITTED",
];
export const fileTypes = ["Photograph", "IIF Form", "Report", "Fingerprints", "Documents", "Other", "Psychotropic Substances"];
export const reportSubtypes = [
  "Case Diary", "Case Progress Report", "Inquiry Report", "Officer-in-Charge of Police Station’s Recommendation",
  "Superintendent / Deputy Commissioner of Police’s Recommendation", "Forensic Science Laboratory Report", "Post-Mortem Report",
];
export const fileSubtypesByType: Record<string, readonly string[]> = {
  Report: reportSubtypes,
  Documents: ["Address Proof", "Identification Proof", "Age Proof", "Registration Proof", "Complaint", "Court Order / Judgment", "Other Document"],
  "IIF Form": ["IIF-I (FIR)", "IIF-II (Crime Details)", "IIF-III (Arrest / Court Surrender)", "IIF-IV (Property Seizure)", "IIF-V (Final Form / Report)", "IIF-VI (Court Disposal)"],
  Photograph: ["Accused Photograph", "Document Scan", "Other Photograph"],
  Fingerprints: ["Accused Fingerprints", "Other Fingerprints"],
  Other: ["General", "Court Order", "Other"],
  "Psychotropic Substances": ["Seizure Memo", "FSL Report", "Other"],
};
export const fileFormats = "jpg,jpeg,png,gif,bitmap,doc,docx,ppt,pptx,pdf,xlsx,xls,txt,avi,mp3,mp4,mpg,mpeg,wav,wmv".split(",");
export const maxFileSize = 1024 * 1024;
export const maxTotalSize = 5012 * 1024;

export type AppealField = {
  label: string;
  displayLabel?: string;
  required?: boolean;
  kind?: "date" | "area" | "number" | "radio";
  options?: readonly string[];
  custom?: boolean;
};
export const appealFields: AppealField[] = [
  { label: "Court Type", required: true, options: courtTypes, custom: true },
  { label: "Court Name", required: true },
  { label: "Appellant Party", displayLabel: "Appealing Party", required: true, kind: "radio", options: ["State", "Accused"] },
  { label: "Appeal Type", required: true, options: appealTypes },
  { label: "Court Strictures", kind: "area" },
  { label: "Judgment Date", required: true, kind: "date" },
  { label: "Judge’s Name", displayLabel: "Name of Judge", required: true },
  { label: "Appeal No.", required: true },
  { label: "Appeal Date", required: true, kind: "date" },
  { label: "Key Observations", displayLabel: "Notable observations", required: true, kind: "area" },
  { label: "Remarks on Further Appeal, if any", displayLabel: "Remarks (in regard to further appeal, if any)" },
];
export const identityFields: AppealField[] = [
  { label: "UID / Other Identification", displayLabel: "UID" },
  { label: "First Name" },
  { label: "Middle Name" },
  { label: "Surname / Last Name", displayLabel: "Last Name" },
  { label: "NPR" },
  { label: "Relationship Type", displayLabel: "Relation Type" },
  { label: "Relative’s Name", displayLabel: "Relative Name" },
  { label: "Religion" },
];
export const outcomeFields: AppealField[] = [
  { label: "Nature of Disposal", options: ["Conviction", "Acquittal", "Sentence / Punishment", "Discharged"], custom: true },
  { label: "Sentence Upheld?", displayLabel: "Punishment Retained", required: true, kind: "radio", options: ["Yes", "No"] },
  { label: "Public Prosecutor’s Name", displayLabel: "Public Prosecutor Name", required: true },
  { label: "Regular Criminal No." },
  { label: "Punishment Type", displayLabel: "Type of punishment", required: true, options: punishmentTypes, custom: true },
  { label: "Bond Amount (₹)", displayLabel: "Bond Amount (Rs)", kind: "number" },
  { label: "Appeal Outcome", displayLabel: "Result of Appeal", required: true, options: appealOutcomes },
  ...["Imprisonment Period", "Bond Period"].flatMap(period => ["Years", "Months", "Days"].map(unit => ({
    label: `${period} (${unit})`, kind: "number" as const,
  }))),
  { label: "Fine Amount (₹)", displayLabel: "Amount of fine (Rs)", kind: "number" },
];

export type Values = Record<string, string>;
export type AppealAttachment = { id: string; name: string; fileType: string; subtype: string; description: string; size: number; data?: string };
export type AccusedOutcome = { personId: string; values: Values; compensation: Values[]; acts: Values[] };
export type AppealDraft = { values: Values; accused: AccusedOutcome[]; attachments: AppealAttachment[]; submitted?: boolean };
export type Appeal = AppealDraft & { id: string; revision: string; requestNo?: string; submitted?: boolean; updatedAt: string; updatedBy: string };
export type AppealableFir = { id: string; number: string; date: string; station: string; district: string; caseNo: string; caseType: string; caseKind?: "FIR" | "Petty Case" };
export type AppealCase = AppealableFir & {
  court: string; courtType: string; decisionDate: string; decisionType: string; chargeSheet: string; chargeSheetDate: string;
  judgeName?: string; courtStrictures?: string; publicProsecutor?: string;
  accused: { id: string; name: string; relativeName: string; relation: string; currentAddress: string; permanentAddress: string; district?: string; state?: string; country?: string; uid?: string; npr?: string }[];
  acts: Values[];
};
export type AppealRegisterRow = AppealableFir & {
  appealId: string; appealNo: string; appealDate: string; appealType: string; court: string;
  requestNo?: string; submitted?: boolean; disposalDate?: string; disposalType?: string;
  outcomes: string[]; updatedAt: string; updatedBy: string;
};
