export type TemplateCategory =
  | "gd"
  | "fir"
  | "enquiry"
  | "prosecution"
  | "tada"
  | "registrations"
  | "reports";

export type TemplateKind =
  | "register"
  | "letter"
  | "notice"
  | "proforma"
  | "claim"
  | "certificate";

export type TemplateSectionType = "paragraph" | "keyvalue" | "table" | "checklist";

export interface TemplateSectionBlock {
  id: string;
  type: TemplateSectionType;
  title: string;
  body?: string;
  pairs?: Array<{ label: string; value: string }>;
  columns?: string[];
  rows?: string[][];
  items?: string[];
}

export interface TemplatePrintSettings {
  pageSize: "A4" | "Legal";
  orientation: "portrait" | "landscape";
  marginMm: number;
  showHeader: boolean;
  showFooter: boolean;
  showLogo: boolean;
}

export interface TemplateDoc {
  header: {
    officeName: string;
    subTitle: string;
    refFormat: string;
    dateFormat: string;
    recipient: string;
    subject: string;
  };
  fields: Array<{
    key: string;
    label: string;
    placeholder: string;
    required?: boolean;
  }>;
  sections: TemplateSectionBlock[];
  footer: {
    signatoryLeft: string;
    signatoryCenter: string;
    signatoryRight: string;
    copyTo: string;
  };
  print: TemplatePrintSettings;
}

export interface UnifiedTemplate {
  id: string;
  name: string;
  short: string;
  category: TemplateCategory;
  kind: TemplateKind;
  isSystem: boolean;
  doc: TemplateDoc;
}

export interface ResolvedTemplate extends UnifiedTemplate {
  enabled: boolean;
  hasOverride: boolean;
  updatedAt?: string;
}
