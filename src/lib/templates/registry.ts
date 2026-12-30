import type {
  TemplateCategory,
  TemplateDoc,
  TemplateKind,
  UnifiedTemplate,
} from "./types";

export interface CategoryMeta {
  key: TemplateCategory;
  label: string;
  shortLabel: string;
  description: string;
  defaultKind: TemplateKind;
  accentHex: string;
  badgeClass: string;
  stripClass: string;
  iconName: "BookOpen" | "FileText" | "Search" | "Scale" | "Receipt" | "ClipboardCheck" | "FileBarChart";
}

export const CATEGORY_BUTTONS: CategoryMeta[] = [
  {
    key: "gd",
    label: "General Diary (GD)",
    shortLabel: "GD",
    description: "Roznamcha registers, arrival/departure entries, and daily GD extracts",
    defaultKind: "register",
    accentHex: "#1d4ed8",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
    stripClass: "bg-blue-600",
    iconName: "BookOpen",
  },
  {
    key: "fir",
    label: "FIR & Investigation",
    shortLabel: "FIR",
    description: "Case diaries, arrest memos, seizure memos, and IIF proformas",
    defaultKind: "proforma",
    accentHex: "#b91c1c",
    badgeClass: "bg-red-50 text-red-800 border-red-200",
    stripClass: "bg-red-600",
    iconName: "FileText",
  },
  {
    key: "enquiry",
    label: "Complaints & Enquiry",
    shortLabel: "Enquiry",
    description: "Summons, notices, enquiry reports, and complainant acknowledgements",
    defaultKind: "notice",
    accentHex: "#7c3aed",
    badgeClass: "bg-violet-50 text-violet-800 border-violet-200",
    stripClass: "bg-violet-600",
    iconName: "Search",
  },
  {
    key: "prosecution",
    label: "Prosecution & Court",
    shortLabel: "Prosecution",
    description: "Scrutiny checklists, challan forwarding letters, and court memos",
    defaultKind: "letter",
    accentHex: "#0f766e",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
    stripClass: "bg-teal-600",
    iconName: "Scale",
  },
  {
    key: "tada",
    label: "TA / DA & Admin",
    shortLabel: "TA/DA",
    description: "Travelling allowance claim bills, duty certificates, and office orders",
    defaultKind: "claim",
    accentHex: "#b45309",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    stripClass: "bg-amber-600",
    iconName: "Receipt",
  },
  {
    key: "registrations",
    label: "Missing & Lost Reports",
    shortLabel: "Registrations",
    description: "Missing person hue-and-cry notices and lost property certificates",
    defaultKind: "certificate",
    accentHex: "#15803d",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    stripClass: "bg-emerald-600",
    iconName: "ClipboardCheck",
  },
  {
    key: "reports",
    label: "District & Briefing Reports",
    shortLabel: "Reports",
    description: "Crime SITREP, Weekly Crime Diary, and IGP / Supervisory briefings",
    defaultKind: "register",
    accentHex: "#0369a1",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    stripClass: "bg-sky-600",
    iconName: "FileBarChart",
  },
];

export const CATEGORY_MAP: Record<TemplateCategory, CategoryMeta> = Object.fromEntries(
  CATEGORY_BUTTONS.map((c) => [c.key, c])
) as Record<TemplateCategory, CategoryMeta>;

export const KIND_LABEL: Record<TemplateKind, string> = {
  register: "Register Layout",
  letter: "Official Letter",
  notice: "Statutory Notice",
  proforma: "Structured Proforma",
  claim: "Claim / Bill Form",
  certificate: "Certificate / Receipt",
};

export const KIND_ACCENT: Record<TemplateKind, string> = {
  register: "bg-blue-100 text-blue-800 border-blue-200",
  letter: "bg-teal-100 text-teal-800 border-teal-200",
  notice: "bg-violet-100 text-violet-800 border-violet-200",
  proforma: "bg-red-100 text-red-800 border-red-200",
  claim: "bg-amber-100 text-amber-800 border-amber-200",
  certificate: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

export const MODULE_PLACEHOLDERS: Record<TemplateCategory, Array<{ token: string; label: string }>> = {
  gd: [
    { token: "{{police_station}}", label: "Police Station" },
    { token: "{{district}}", label: "District" },
    { token: "{{gd_number}}", label: "GD No." },
    { token: "{{date}}", label: "Date" },
    { token: "{{time}}", label: "Time" },
    { token: "{{officer_name}}", label: "Officer Name" },
    { token: "{{officer_rank}}", label: "Rank" },
    { token: "{{subject}}", label: "Subject" },
  ],
  fir: [
    { token: "{{police_station}}", label: "Police Station" },
    { token: "{{district}}", label: "District" },
    { token: "{{fir_number}}", label: "FIR No." },
    { token: "{{fir_date}}", label: "FIR Date" },
    { token: "{{acts_sections}}", label: "Acts & Sections" },
    { token: "{{io_name}}", label: "IO Name" },
    { token: "{{accused_name}}", label: "Accused Name" },
    { token: "{{date}}", label: "Current Date" },
  ],
  enquiry: [
    { token: "{{police_station}}", label: "Police Station" },
    { token: "{{district}}", label: "District" },
    { token: "{{complaint_number}}", label: "Complaint No." },
    { token: "{{complainant_name}}", label: "Complainant" },
    { token: "{{eo_name}}", label: "Enquiry Officer" },
    { token: "{{appearance_date}}", label: "Appearance Date" },
    { token: "{{date}}", label: "Issue Date" },
  ],
  prosecution: [
    { token: "{{police_station}}", label: "Police Station" },
    { token: "{{district}}", label: "District" },
    { token: "{{fir_number}}", label: "FIR No." },
    { token: "{{court_name}}", label: "Court Name" },
    { token: "{{prosecutor_name}}", label: "ADA / APP Name" },
    { token: "{{date}}", label: "Date" },
  ],
  tada: [
    { token: "{{police_station}}", label: "Unit / PS" },
    { token: "{{district}}", label: "District" },
    { token: "{{officer_name}}", label: "Claimant Name" },
    { token: "{{belt_no}}", label: "Belt / PNO" },
    { token: "{{claim_amount}}", label: "Claim Amount" },
    { token: "{{date}}", label: "Date" },
  ],
  registrations: [
    { token: "{{police_station}}", label: "Police Station" },
    { token: "{{district}}", label: "District" },
    { token: "{{report_number}}", label: "Report No." },
    { token: "{{person_or_item}}", label: "Person / Property" },
    { token: "{{complainant_name}}", label: "Informant" },
    { token: "{{date}}", label: "Date" },
  ],
  reports: [
    { token: "{{district}}", label: "District" },
    { token: "{{police_station}}", label: "Unit / Range" },
    { token: "{{period_range}}", label: "Period Range" },
    { token: "{{officer_name}}", label: "Presenting Officer" },
    { token: "{{total_cases}}", label: "Total Cases" },
    { token: "{{date}}", label: "Report Date" },
  ],
};

export function createStarterTemplateDoc(category: TemplateCategory): TemplateDoc {
  const meta = CATEGORY_MAP[category];
  return {
    header: {
      officeName: "HARYANA POLICE — {{police_station}}, DISTRICT {{district}}",
      subTitle: `${meta.label.toUpperCase()} — OFFICIAL FORMAT`,
      refFormat: "Ref No: {{ref_no}}",
      dateFormat: "Date: {{date}}",
      recipient: "To, The Concerned Authority / Officer",
      subject: "Subject: {{subject}}",
    },
    fields: [
      { key: "ref_no", label: "Reference Number", placeholder: "e.g. HAR-PNP-2026-001", required: true },
      { key: "date", label: "Document Date", placeholder: "DD/MM/YYYY", required: true },
    ],
    sections: [
      {
        id: "sec_intro",
        type: "paragraph",
        title: "Opening Statement",
        body: "With reference to {{ref_no}} dated {{date}} at {{police_station}}, District {{district}}, the following details are recorded for official action.",
      },
      {
        id: "sec_table",
        type: "table",
        title: "Particulars",
        columns: ["S.No.", "Particulars", "Remarks"],
        rows: [["1", "Sample Entry", "Verified"]],
      },
    ],
    footer: {
      signatoryLeft: "Prepared by: MHC / Reader",
      signatoryCenter: "Checked by: SI / Inspector",
      signatoryRight: "SHO / In-Charge {{police_station}}",
      copyTo: "Copy to: Office Record / Concerned Branch",
    },
    print: {
      pageSize: "A4",
      orientation: "portrait",
      marginMm: 10,
      showHeader: true,
      showFooter: true,
      showLogo: true,
    },
  };
}

export const SYSTEM_TEMPLATES: UnifiedTemplate[] = [
  {
    id: "sys-gd-register-ii",
    name: "General Diary Register No. II",
    short: "Daily Roznamcha register format with GD No., Time, Date, Day, Officer, Entry Type, Subject & Brief.",
    category: "gd",
    kind: "register",
    isSystem: true,
    doc: {
      header: {
        officeName: "GENERAL DIARY REGISTER NO. II",
        subTitle: "{{police_station}}, DISTRICT {{district}}",
        refFormat: "GD Number: {{gd_number}} | Time: {{time}}",
        dateFormat: "Date: {{date}}",
        recipient: "Rank: {{officer_rank}} | Name: {{officer_name}} | Belt/UPC: {{belt_no}}",
        subject: "Entry Type: {{entry_type}} — Subject: {{subject}}",
      },
      fields: [
        { key: "gd_number", label: "GD Number", placeholder: "01", required: true },
        { key: "officer_name", label: "Entry for Officer", placeholder: "Officer Name & Rank", required: true },
      ],
      sections: [
        {
          id: "gd_cols",
          type: "table",
          title: "Roznamcha Register Columns",
          columns: ["GD No.", "Time", "Entry Type", "Officer", "Subject", "Brief"],
          rows: [["{{gd_number}}", "{{time}}", "{{entry_type}}", "{{officer_name}} ({{officer_rank}})", "{{subject}}", "Entered in Roznamcha."]],
        },
      ],
      footer: {
        signatoryLeft: "Station Seal",
        signatoryCenter: "",
        signatoryRight: "{{police_station}} | Date: {{date}}",
        copyTo: "",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 8, showHeader: true, showFooter: true, showLogo: true },
    },
  },
  {
    id: "sys-gd-extract-copy",
    name: "Certified GD Extract Copy",
    short: "Single-entry certified Roznamcha extract for court or departmental submission.",
    category: "gd",
    kind: "certificate",
    isSystem: true,
    doc: {
      header: {
        officeName: "OFFICE OF THE STATION HOUSE OFFICER, {{police_station}}",
        subTitle: "CERTIFIED TRUE COPY OF GENERAL DIARY ENTRY",
        refFormat: "GD Entry No: {{gd_number}}",
        dateFormat: "Dated: {{date}} at {{time}}",
        recipient: "To Whomsoever It May Concern / Ld. Court",
        subject: "Certified Extract: {{subject}}",
      },
      fields: [
        { key: "gd_number", label: "GD Number", placeholder: "GD-YYYY-MM-DD-001", required: true },
        { key: "officer_name", label: "Recording Officer", placeholder: "Name & Rank", required: true },
      ],
      sections: [
        {
          id: "gd_ext_body",
          type: "paragraph",
          title: "Certified Extract",
          body: "Certified that GD Entry No. {{gd_number}} dated {{date}} ({{time}}) is recorded in the Roznamcha of {{police_station}}, District {{district}} by {{officer_name}} ({{officer_rank}}) regarding: {{subject}}.",
        },
      ],
      footer: {
        signatoryLeft: "MHC / Roznamcha Moharrir",
        signatoryCenter: "",
        signatoryRight: "Station House Officer, {{police_station}}",
        copyTo: "Issued on official request / court order.",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 10, showHeader: true, showFooter: true, showLogo: true },
    },
  },
  {
    id: "sys-fir-arrest-memo",
    name: "Arrest / Personal Search Memo (IIF-III)",
    short: "BNSS statutory arrest & jama-talashi memo with witness and relative intimation fields.",
    category: "fir",
    kind: "proforma",
    isSystem: true,
    doc: {
      header: {
        officeName: "HARYANA POLICE — {{police_station}}, DISTRICT {{district}}",
        subTitle: "ARREST / COURT SURRENDER MEMO (SECTION 36 BNSS)",
        refFormat: "FIR No: {{fir_number}}",
        dateFormat: "FIR Date: {{fir_date}}",
        recipient: "Ld. Area Magistrate / Case File",
        subject: "Arrest Memo — {{accused_name}} ({{acts_sections}})",
      },
      fields: [
        { key: "fir_number", label: "FIR Number", placeholder: "FIR/0001/2026", required: true },
        { key: "accused_name", label: "Accused Full Name", placeholder: "Name & Parentage", required: true },
      ],
      sections: [
        {
          id: "fir_arr_kv",
          type: "keyvalue",
          title: "Arrest Particulars",
          pairs: [
            { label: "FIR No. & Sections", value: "{{fir_number}} — {{acts_sections}}" },
            { label: "Arrested Person", value: "{{accused_name}}" },
            { label: "Arresting Officer", value: "{{io_name}}" },
          ],
        },
        {
          id: "fir_arr_chk",
          type: "checklist",
          title: "Mandatory BNSS Compliance",
          items: [
            "Grounds of arrest explained to the arrestee",
            "Relative / nominated person informed",
            "Medical examination (MLR) conducted",
          ],
        },
      ],
      footer: {
        signatoryLeft: "Signature of Arrested Person",
        signatoryCenter: "Signature of Witness",
        signatoryRight: "Investigating Officer ({{io_name}})",
        copyTo: "Copy to: Accused / Family Member / Case Diary",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 10, showHeader: true, showFooter: true, showLogo: true },
    },
  },
  {
    id: "sys-fir-property-seizure",
    name: "Property Seizure Memo (Fard Makboojgi)",
    short: "Seizure memo format for recovered case property, vehicles, electronics, and currency.",
    category: "fir",
    kind: "proforma",
    isSystem: true,
    doc: {
      header: {
        officeName: "HARYANA POLICE — {{police_station}}, DISTRICT {{district}}",
        subTitle: "PROPERTY SEIZURE MEMO (FARD MAKBOOJGI)",
        refFormat: "FIR No: {{fir_number}}",
        dateFormat: "Date of Seizure: {{date}}",
        recipient: "Malkhana Moharrir / Ld. Court",
        subject: "Seizure of Case Property u/s {{acts_sections}}",
      },
      fields: [
        { key: "fir_number", label: "FIR Number", placeholder: "FIR/0001/2026", required: true },
        { key: "io_name", label: "Seizing Officer", placeholder: "IO Name & Rank", required: true },
      ],
      sections: [
        {
          id: "fir_seiz_tbl",
          type: "table",
          title: "Seized Articles",
          columns: ["S.No.", "Description of Article", "Identification / Serial No.", "Est. Value (INR)"],
          rows: [["1", "Recovered Case Property", "Sealed with seal 'HR'", "0"]],
        },
      ],
      footer: {
        signatoryLeft: "Witness 1 & 2",
        signatoryCenter: "Possessor / Accused",
        signatoryRight: "Seizing Officer ({{io_name}})",
        copyTo: "Copy to: Malkhana Register No. 19",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 10, showHeader: true, showFooter: true, showLogo: true },
    },
  },
  {
    id: "sys-enquiry-bnss-notice",
    name: "Notice for Appearance (u/s 35(3) / 179 BNSS)",
    short: "Enquiry / investigation appearance notice to complainant, witness, or respondent.",
    category: "enquiry",
    kind: "notice",
    isSystem: true,
    doc: {
      header: {
        officeName: "OFFICE OF THE ENQUIRY OFFICER, {{police_station}}",
        subTitle: "NOTICE FOR APPEARANCE IN ENQUIRY",
        refFormat: "Complaint No: {{complaint_number}}",
        dateFormat: "Issued on: {{date}}",
        recipient: "To, {{complainant_name}}",
        subject: "Appearance Notice regarding Complaint {{complaint_number}}",
      },
      fields: [
        { key: "complaint_number", label: "Complaint Number", placeholder: "HAR-PNP-2026-CMP-001", required: true },
        { key: "appearance_date", label: "Appearance Date & Time", placeholder: "DD/MM/YYYY 10:30 AM", required: true },
      ],
      sections: [
        {
          id: "enq_notice_body",
          type: "paragraph",
          title: "Notice Text",
          body: "You are hereby informed to appear before {{eo_name}} at {{police_station}}, District {{district}} on {{appearance_date}} along with all relevant documents/evidence in connection with Complaint No. {{complaint_number}}.",
        },
      ],
      footer: {
        signatoryLeft: "Recipient Signature",
        signatoryCenter: "",
        signatoryRight: "Enquiry Officer ({{eo_name}})",
        copyTo: "Copy to: Complaint Enquiry File",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 12, showHeader: true, showFooter: true, showLogo: true },
    },
  },
  {
    id: "sys-prosecution-scrutiny",
    name: "Challan Scrutiny & Forwarding Checklist",
    short: "Pre-submission prosecution scrutiny checklist and forwarding memo for Ld. Court.",
    category: "prosecution",
    kind: "letter",
    isSystem: true,
    doc: {
      header: {
        officeName: "HARYANA POLICE — {{police_station}}, DISTRICT {{district}}",
        subTitle: "CHALLAN SCRUTINY & FORWARDING MEMO",
        refFormat: "FIR No: {{fir_number}}",
        dateFormat: "Date: {{date}}",
        recipient: "To, The Ld. District Attorney / {{prosecutor_name}}, {{court_name}}",
        subject: "Submission of Final Report (Challan) for Scrutiny — {{fir_number}}",
      },
      fields: [
        { key: "fir_number", label: "FIR Number", placeholder: "FIR/0001/2026", required: true },
        { key: "court_name", label: "Court Name", placeholder: "Court of CJM / JMIC", required: true },
      ],
      sections: [
        {
          id: "pros_chk",
          type: "checklist",
          title: "Scrutiny Verification Items",
          items: [
            "IIF-I to IIF-V forms duly signed & attached",
            "FSL / MLR / Expert reports annexed",
            "List of witnesses & case property verified",
          ],
        },
      ],
      footer: {
        signatoryLeft: "Investigating Officer",
        signatoryCenter: "SHO {{police_station}}",
        signatoryRight: "ADA / Public Prosecutor ({{prosecutor_name}})",
        copyTo: "Copy to: Prosecution Branch / Court Naib",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 10, showHeader: true, showFooter: true, showLogo: true },
    },
  },
  {
    id: "sys-tada-claim-bill",
    name: "TA / DA Travelling Allowance Bill",
    short: "Standard official journey TA/DA claim bill with departure, arrival, and fare table.",
    category: "tada",
    kind: "claim",
    isSystem: true,
    doc: {
      header: {
        officeName: "HARYANA POLICE — {{police_station}}, DISTRICT {{district}}",
        subTitle: "TRAVELLING ALLOWANCE (TA/DA) CLAIM BILL",
        refFormat: "Claimant: {{officer_name}} ({{belt_no}})",
        dateFormat: "Bill Date: {{date}}",
        recipient: "To, The Superintendent of Police / DDO, {{district}}",
        subject: "TA/DA Claim for Official Duty — Total Rs. {{claim_amount}}",
      },
      fields: [
        { key: "officer_name", label: "Officer Name", placeholder: "Full Name & Rank", required: true },
        { key: "claim_amount", label: "Total Claim Amount", placeholder: "0.00", required: true },
      ],
      sections: [
        {
          id: "tada_tbl",
          type: "table",
          title: "Journey Details",
          columns: ["Date", "From", "To", "Mode / Class", "Purpose", "Amount (INR)"],
          rows: [["{{date}}", "{{police_station}}", "Outstation Duty", "Govt / Bus", "Investigation / Summons", "{{claim_amount}}"]],
        },
      ],
      footer: {
        signatoryLeft: "Signature of Claimant ({{officer_name}})",
        signatoryCenter: "Verified by SHO / I/C",
        signatoryRight: "Controlling Officer / DDO, {{district}}",
        copyTo: "Copy to: Accounts Branch",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 10, showHeader: true, showFooter: true, showLogo: true },
    },
  },
  {
    id: "sys-reg-lost-certificate",
    name: "Lost Property / Document Report Certificate",
    short: "Official digitally verifiable lost-article report certificate for citizen issuance.",
    category: "registrations",
    kind: "certificate",
    isSystem: true,
    doc: {
      header: {
        officeName: "HARYANA POLICE — {{police_station}}, DISTRICT {{district}}",
        subTitle: "LOST PROPERTY / DOCUMENT REPORT CERTIFICATE",
        refFormat: "Report No: {{report_number}}",
        dateFormat: "Date: {{date}}",
        recipient: "Issued to: {{complainant_name}}",
        subject: "Lost Article Certificate — {{person_or_item}}",
      },
      fields: [
        { key: "report_number", label: "Report Number", placeholder: "LP-2026-0001", required: true },
        { key: "person_or_item", label: "Lost Item Description", placeholder: "e.g. Mobile / Driving Licence", required: true },
      ],
      sections: [
        {
          id: "reg_body",
          type: "paragraph",
          title: "Certificate Statement",
          body: "This is to certify that {{complainant_name}} has lodged Report No. {{report_number}} dated {{date}} at {{police_station}}, District {{district}} regarding loss of {{person_or_item}}. This report is for duplicate issuance / insurance purposes only and is not a cognizable FIR.",
        },
      ],
      footer: {
        signatoryLeft: "Informant ({{complainant_name}})",
        signatoryCenter: "",
        signatoryRight: "Duty Officer / SHO, {{police_station}}",
        copyTo: "System-generated verifiable record.",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 12, showHeader: true, showFooter: true, showLogo: true },
    },
  },
  // ── Generate Report: FIR Statutory Reports (u/s 193 BNSS) ────────────────────────
  ...([
    {
      id: "sys-fir-report-chargesheet",
      name: "Final Report / Chargesheet (दोषारोप पत्र)",
      short: "Police Report u/s 193 BNSS with prima facie evidence for trial.",
      subTitle: "FINAL REPORT / CHARGESHEET (U/S 193 BNSS)",
      body: "On completion of investigation in {{fir_number}} dated {{fir_date}} u/s {{acts_sections}}, prima facie offence is established against accused {{accused_name}}. Challan is submitted before the Ld. Court for trial.",
    },
    {
      id: "sys-fir-report-closure",
      name: "Closure Report / Cancellation (खारिजी रिपोर्ट)",
      short: "Grounds for closure due to lack of evidence, mistake of fact, or compromise.",
      subTitle: "CLOSURE / CANCELLATION REPORT (KHARIJI)",
      body: "During investigation of {{fir_number}} dated {{fir_date}} u/s {{acts_sections}}, insufficient evidence / mistake of fact was found. Cancellation report is respectfully submitted for acceptance.",
    },
    {
      id: "sys-fir-report-untraced",
      name: "Untraced Report (अदम सुराग)",
      short: "Investigation report when culprits or stolen property remain untraced.",
      subTitle: "UNTRACED FINAL REPORT (ADAM SURAG)",
      body: "All sincere efforts and technical/field verification were made in {{fir_number}} dated {{fir_date}} u/s {{acts_sections}}, however the accused/property remain untraced. Untraced report is submitted subject to reopening upon clue.",
    },
    {
      id: "sys-fir-report-progress",
      name: "Supervisory Progress Report (केस प्रगति रिपोर्ट)",
      short: "Periodic progress submission for SHO / DSP / SP review.",
      subTitle: "SUPERVISORY CASE PROGRESS REPORT",
      body: "Investigation status and action taken so far in {{fir_number}} dated {{fir_date}} u/s {{acts_sections}} are submitted for kind perusal and supervisory directions of senior officers.",
    },
    {
      id: "sys-fir-report-abated",
      name: "Abated Final Report (अभियुक्त की मृत्यु)",
      short: "Proceedings abated due to demise of sole accused person.",
      subTitle: "ABATED FINAL REPORT (ON DEATH OF ACCUSED)",
      body: "Sole accused {{accused_name}} in {{fir_number}} dated {{fir_date}} u/s {{acts_sections}} has expired (death verification enclosed). Proceedings stand abated.",
    },
  ] as const).map((r): UnifiedTemplate => ({
    id: r.id,
    name: r.name,
    short: r.short,
    category: "fir",
    kind: "letter",
    isSystem: true,
    doc: {
      header: {
        officeName: "HARYANA POLICE — {{police_station}}, DISTRICT {{district}}",
        subTitle: r.subTitle,
        refFormat: "FIR No: {{fir_number}}",
        dateFormat: "FIR Date: {{fir_date}}",
        recipient: "To, The Ld. Area Magistrate / Supervisory Officer",
        subject: `${r.name} — {{fir_number}} ({{acts_sections}})`,
      },
      fields: [
        { key: "fir_number", label: "FIR Number", placeholder: "FIR/0001/2026", required: true },
        { key: "acts_sections", label: "Acts & Sections", placeholder: "BNS Sections", required: true },
      ],
      sections: [
        {
          id: `${r.id}_kv`,
          type: "keyvalue",
          title: "Case Summary",
          pairs: [
            { label: "FIR No. & Date", value: "{{fir_number}} dated {{fir_date}}" },
            { label: "Acts & Sections", value: "{{acts_sections}}" },
            { label: "Accused / Party", value: "{{accused_name}}" },
            { label: "Investigating Officer", value: "{{io_name}}" },
          ],
        },
        {
          id: `${r.id}_body`,
          type: "paragraph",
          title: "Findings & Conclusion",
          body: r.body,
        },
      ],
      footer: {
        signatoryLeft: "Investigating Officer ({{io_name}})",
        signatoryCenter: "SHO {{police_station}}",
        signatoryRight: "DSP / Supervisory Officer",
        copyTo: "Copy to: Case Diary / Prosecution Branch",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 10, showHeader: true, showFooter: true, showLogo: true },
    },
  })),
  // ── Generate Report: Complaint Recommendation Reports (6 Types) ────────────────────
  ...([
    {
      id: "sys-enquiry-report-zamini",
      name: "1. Zamini — Land & Boundary Dispute Report",
      short: "Recommendation report for land, possession, and boundary demarcation complaints.",
      subTitle: "ENQUIRY RECOMMENDATION REPORT — ZAMINI (LAND DISPUTE)",
      body: "Enquiry into Complaint {{complaint_number}} filed by {{complainant_name}} reveals a civil/revenue land & boundary demarcation dispute. Parties are advised to seek demarcation/relief from the Revenue / Civil Court; preventive peace measures noted.",
    },
    {
      id: "sys-enquiry-report-diwani",
      name: "2. Diwani — Civil & Monetary Dispute Report",
      short: "Recommendation report for civil, contractual, and monetary dealing complaints.",
      subTitle: "ENQUIRY RECOMMENDATION REPORT — DIWANI (CIVIL / MONETARY)",
      body: "On enquiry of Complaint {{complaint_number}} ({{complainant_name}}), the matter pertains to civil/monetary recovery without criminal intent. Recommended for disposal as Diwani (Civil Nature).",
    },
    {
      id: "sys-enquiry-report-ncr",
      name: "3. NCR — Non-Cognizable Report u/s 174 BNSS",
      short: "Recommendation report for non-cognizable offences u/s 174 BNSS.",
      subTitle: "ENQUIRY RECOMMENDATION REPORT — NCR (U/S 174 BNSS)",
      body: "Enquiry into Complaint {{complaint_number}} discloses a non-cognizable offence. Recommended for entry in NCR Register u/s 174 BNSS and intimation to {{complainant_name}}.",
    },
    {
      id: "sys-enquiry-report-fir",
      name: "4. FIR — Cognizable Offence Recommendation",
      short: "Enquiry report recommending registration of regular FIR for cognizable offence.",
      subTitle: "ENQUIRY RECOMMENDATION REPORT — REGULAR FIR",
      body: "Enquiry into Complaint {{complaint_number}} lodged by {{complainant_name}} establishes commission of a cognizable offence. Recommended for registration of regular FIR at {{police_station}}.",
    },
    {
      id: "sys-enquiry-report-nivaran",
      name: "5. Nivaran — Preventive Action u/s 126/170 BNSS",
      short: "Recommendation report for preventive action u/s 126/170 BNSS & disposal.",
      subTitle: "ENQUIRY RECOMMENDATION REPORT — NIVARAN (PREVENTIVE ACTION)",
      body: "To prevent breach of peace arising out of Complaint {{complaint_number}}, preventive action u/s 126/170 BNSS has been initiated and kalandra submitted before the Ld. SDM / Executive Magistrate.",
    },
    {
      id: "sys-enquiry-report-razinama",
      name: "6. Razinama — Mutual Compromise & Settlement",
      short: "Recommendation report recording mutual compromise and settlement accord.",
      subTitle: "ENQUIRY RECOMMENDATION REPORT — RAZINAMA (SETTLEMENT)",
      body: "Both parties in Complaint {{complaint_number}} ({{complainant_name}} and respondent) have voluntarily arrived at an amicable compromise (Razinama enclosed). Recommended for filing/disposal.",
    },
  ] as const).map((r): UnifiedTemplate => ({
    id: r.id,
    name: r.name,
    short: r.short,
    category: "enquiry",
    kind: "letter",
    isSystem: true,
    doc: {
      header: {
        officeName: "OFFICE OF THE ENQUIRY OFFICER, {{police_station}}",
        subTitle: r.subTitle,
        refFormat: "Complaint No: {{complaint_number}}",
        dateFormat: "Date: {{date}}",
        recipient: "To, The Station House Officer / Senior Officer, {{district}}",
        subject: `${r.name} — {{complaint_number}}`,
      },
      fields: [
        { key: "complaint_number", label: "Complaint No.", placeholder: "HAR-PNP-2026-CMP-001", required: true },
        { key: "complainant_name", label: "Complainant Name", placeholder: "Full Name", required: true },
      ],
      sections: [
        {
          id: `${r.id}_kv`,
          type: "keyvalue",
          title: "Complaint Details",
          pairs: [
            { label: "Complaint No.", value: "{{complaint_number}}" },
            { label: "Complainant", value: "{{complainant_name}}" },
            { label: "Enquiry Officer", value: "{{eo_name}}" },
          ],
        },
        {
          id: `${r.id}_body`,
          type: "paragraph",
          title: "Enquiry Findings & Recommendation",
          body: r.body,
        },
      ],
      footer: {
        signatoryLeft: "Enquiry Officer ({{eo_name}})",
        signatoryCenter: "SHO {{police_station}}",
        signatoryRight: "Approving Authority ({{district}})",
        copyTo: "Copy to: Complaint Disposal Register",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 10, showHeader: true, showFooter: true, showLogo: true },
    },
  })),
  // ── District & Briefing Reports ──────────────────────────────────────────────────
  {
    id: "sys-report-crime-sitrep",
    name: "Crime SITREP (Superintendent of Police)",
    short: "Official Haryana Police A4 Crime SITREP format (Sections I–XI) for SP, District.",
    category: "reports",
    kind: "register",
    isSystem: true,
    doc: {
      header: {
        officeName: "CRIME SITREP For SUPERINTENDENT OF POLICE, {{district}}",
        subTitle: "Up to Midnight of {{date}}",
        refFormat: "Period: {{period_range}}",
        dateFormat: "Report Date: {{date}}",
        recipient: "Superintendent of Police, {{district}}",
        subject: "Section I: Registration of FIR on {{date}}",
      },
      fields: [
        { key: "district", label: "District", placeholder: "Panipat", required: true },
        { key: "period_range", label: "Period Range", placeholder: "DD/MM/YYYY - DD/MM/YYYY", required: true },
      ],
      sections: [
        {
          id: "sitrep_sec1",
          type: "table",
          title: "Section I: Registration of FIR",
          columns: ["Sr. No", "HEAD", "TOTAL NUMBER"],
          rows: [
            ["1", "Murder / Attempt to Murder / Culpable Homicide", "0"],
            ["2", "Rape / POCSO / Crime Against Women", "0"],
            ["3", "Robbery / Dacoity / Snatching", "0"],
            ["4", "Burglary / Theft / MV Theft", "0"],
            ["5", "Cyber Crime / NDPS / Arms / Excise / Gambling", "0"],
            ["6", "Total FIRs Registered", "{{total_cases}}"],
          ],
        },
        {
          id: "sitrep_sec2",
          type: "table",
          title: "Section II- Accused arrested",
          columns: ["SNo.", "Gd No./ Arrest Time", "PS", "FIR No. and U/S", "Head", "FIR Date", "Details of Accused", "Details of IO"],
          rows: [["1", "—", "{{police_station}}", "—", "—", "{{date}}", "—", "{{eo_name}}"]],
        },
        {
          id: "sitrep_sec11",
          type: "table",
          title: "Section XI- FIR Upload Summary Report",
          columns: ["SNo.", "Police Station", "Total FIRs", "Uploaded", "Pending"],
          rows: [["1", "{{police_station}}", "{{total_cases}}", "{{total_cases}}", "0"]],
        },
      ],
      footer: {
        signatoryLeft: "Crime Reader / DSB",
        signatoryCenter: "DSP HQ {{district}}",
        signatoryRight: "Superintendent of Police, {{district}}",
        copyTo: "Copy to: IGP / ADGP Range & DGP Haryana",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 8, showHeader: true, showFooter: true, showLogo: true },
    },
  },
  {
    id: "sys-report-weekly-diary",
    name: "Weekly Crime Diary Workbook",
    short: "Weekly station-wise crime & disposal summary register for supervisory review.",
    category: "reports",
    kind: "register",
    isSystem: true,
    doc: {
      header: {
        officeName: "HARYANA POLICE — {{police_station}}, DISTRICT {{district}}",
        subTitle: "WEEKLY CRIME DIARY",
        refFormat: "Week: {{period_range}}",
        dateFormat: "Date: {{date}}",
        recipient: "To, Supervisory Officer / SP {{district}}",
        subject: "Weekly Crime & Disposal Diary ({{period_range}})",
      },
      fields: [
        { key: "period_range", label: "Week Period", placeholder: "DD/MM/YYYY to DD/MM/YYYY", required: true },
      ],
      sections: [
        {
          id: "weekly_tbl",
          type: "table",
          title: "Weekly Disposal & Pendency",
          columns: ["Category", "Opening", "Instituted", "Disposed", "Closing"],
          rows: [["FIRs / Complaints", "0", "0", "0", "0"]],
        },
      ],
      footer: {
        signatoryLeft: "MHC / Reader",
        signatoryCenter: "SHO {{police_station}}",
        signatoryRight: "DSP / SP {{district}}",
        copyTo: "Copy to: Weekly Diary Record",
      },
      print: { pageSize: "A4", orientation: "landscape", marginMm: 8, showHeader: true, showFooter: true, showLogo: true },
    },
  },
  {
    id: "sys-report-igp-presentation",
    name: "IGP / Range Meeting Presentation Briefing",
    short: "Executive crime review briefing sheet for IGP / Range conference.",
    category: "reports",
    kind: "proforma",
    isSystem: true,
    doc: {
      header: {
        officeName: "DISTRICT POLICE {{district}} — RANGE BRIEFING",
        subTitle: "IGP / RANGE CRIME REVIEW BRIEFING",
        refFormat: "Review Period: {{period_range}}",
        dateFormat: "Date: {{date}}",
        recipient: "Presented before: Worthy Inspector General of Police",
        subject: "Crime & Law-Order Performance Briefing — {{district}}",
      },
      fields: [
        { key: "officer_name", label: "Presenting Officer", placeholder: "SP / DSP Name", required: true },
      ],
      sections: [
        {
          id: "igp_kv",
          type: "keyvalue",
          title: "Key Highlights",
          pairs: [
            { label: "Total Cases Reviewed", value: "{{total_cases}}" },
            { label: "Presenting Officer", value: "{{officer_name}}" },
          ],
        },
      ],
      footer: {
        signatoryLeft: "Prepared by: DSB {{district}}",
        signatoryCenter: "",
        signatoryRight: "Superintendent of Police, {{district}}",
        copyTo: "Confidential — For Range Review Meeting",
      },
      print: { pageSize: "A4", orientation: "portrait", marginMm: 10, showHeader: true, showFooter: true, showLogo: true },
    },
  },
];
