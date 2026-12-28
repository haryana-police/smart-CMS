export type SitStatus = "ACTIVE" | "CLOSED";

export type SitTimelineEventType =
  | "CREATED"
  | "UPDATED"
  | "FIR_ADDED"
  | "FIR_REMOVED"
  | "MEMBER_ADDED"
  | "MEMBER_REMOVED"
  | "HEAD_ASSIGNED"
  | "NOTE"
  | "REPORT_SUBMITTED"
  | "CLOSED"
  | "REOPENED";

export interface SitFirSummary {
  id: string;
  firNumber: string;
  firDate?: string;
  policeStation?: string;
  district?: string;
  complainantName?: string;
  actsAndSections?: string;
  status?: string;
  important?: boolean;
  /** The FIR is no longer present in the register but remains referenced. */
  missing?: boolean;
}

export interface SitMemberInfo {
  id: string;
  userId: string | null;
  name: string;
  rank: string | null;
  pno: string | null;
  role: string | null;
  policeStation: string | null;
  policeStationId: string | null;
  district: string | null;
  isCustom: boolean;
  isHead: boolean;
  addedAt?: string;
}

export interface SitTimelineEntryInfo {
  id: string;
  eventType: SitTimelineEventType | string;
  title: string;
  details: string | null;
  actorId: string | null;
  actorName: string;
  actorRole: string | null;
  createdAt: string;
}

export interface SitReportInfo {
  id: string;
  reportNumber: string;
  subject: string;
  summary: string;
  findings: string | null;
  recommendations: string | null;
  status: string;
  submittedById: string;
  submittedByName: string;
  submittedByRank: string | null;
  submittedByRole: string | null;
  submittedToId: string;
  submittedToName: string;
  createdAt: string;
}

export interface SitNotificationInfo {
  id: string;
  sitId: string;
  sitNumber: string;
  type: string;
  title: string;
  message: string;
  unread: boolean;
  createdAt: string;
}

export interface SitSummary {
  id: string;
  sitNumber: string;
  title: string | null;
  purpose: string | null;
  status: SitStatus;
  district: string | null;
  createdById: string;
  createdByName: string;
  createdByRole: string | null;
  createdByStation: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  closedByName: string | null;
  firs: SitFirSummary[];
  members: SitMemberInfo[];
  timeline?: SitTimelineEntryInfo[];
  reports?: SitReportInfo[];
  /** Whether the requesting user may edit/close/delete this SIT. */
  canManage?: boolean;
  /** Whether the requesting user is the designated SIT Head (can submit report to senior). */
  isHead?: boolean;
  /** Whether the requesting user can add investigation timeline notes. */
  canAddNote?: boolean;
  /** Counts for compact table view. */
  timelineCount?: number;
  reportCount?: number;
}

export interface SitStationOption {
  id: string;
  code: string;
  name: string;
  district: string;
}

export interface SitOfficerOption {
  id: string;
  name: string;
  rank: string;
  pno: string;
  beltNumber?: string;
  role: string;
  roleDisplay?: string;
  stationId: string;
  stationName: string;
  district: string;
}

export interface SitOptionsResponse {
  stations: SitStationOption[];
  officers: SitOfficerOption[];
}

export interface SitActiveMembership {
  id: string;
  sitNumber: string;
  title: string | null;
}

export interface SitFirOption extends SitFirSummary {
  activeSits: SitActiveMembership[];
}

export interface SitFirOptionResponse {
  records: SitFirOption[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  availableYears?: number[];
}

export type SitEntryLinkType = "CASE_DIARY" | "FINAL_REPORT" | "SIT_REPORT";

export interface SitLinkedFirCandidate {
  id: string;
  firNumber: string;
  policeStation?: string;
  sitId: string;
  sitNumber: string;
}

export interface SitFirEntryLinkInfo {
  id: string;
  sitId: string;
  sitNumber: string;
  sourceFirId: string | null;
  sourceFirNumber: string | null;
  targetFirId: string;
  entryType: SitEntryLinkType;
  entryId: string;
  entryTitle: string | null;
  entrySnippet: string | null;
  createdById: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface SitLinkedContextResponse {
  activeSits: Array<{
    id: string;
    sitNumber: string;
    title: string | null;
    isHead: boolean;
    isMember: boolean;
  }>;
  candidateFirs: SitLinkedFirCandidate[];
  incomingLinks: SitFirEntryLinkInfo[];
}

export interface SitListResponse {
  sits: SitSummary[];
  total: number;
  activeCount: number;
  closedCount: number;
  page: number;
  limit: number;
  totalPages: number;
}
