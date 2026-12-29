// IT/Cyber Cell Requests - a requisition an IO sends to the district Cyber Cell
// (CDR/NATGRID/IPDR) or IT Cell (pendrive/hard disk/storage) for an FIR or complaint.

export type RequestCellType = "CYBER_CELL" | "IT_CELL";

export type ItCellItemType = "PENDRIVE" | "HARD_DISK" | "SSD" | "MEMORY_CARD" | "OTHER";

export type CyberProformaType = "CDR" | "NATGRID" | "OTHER" | "IT_HARDWARE";

export type CyberRequestStatus =
  | "PENDING_SHO"
  | "FORWARDED_TO_SUPERVISOR"
  | "SENT"
  | "ACKNOWLEDGED"
  | "REPLIED"
  | "CLOSED"
  | "REJECTED";

export interface CyberAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface CyberRequestTimelineEvent {
  id: string;
  date: string;
  title: string;
  description: string;
  actor: string;
}

export interface CyberRequestAuditEntry {
  id: string;
  timestamp: string;
  action: string;
  officerName: string;
  role: string;
  details: string;
}

export interface CyberRequest {
  id: string;
  requestNumber: string;
  cellType?: RequestCellType;
  itemType?: ItCellItemType;
  itemSpecification?: string;
  firId?: string;
  firNumber?: string;
  complaintId?: string;
  complaintNumber?: string;
  policeStation: string;
  district: string;
  proformaType: CyberProformaType;
  subject: string;
  purpose?: string;
  requiredBy?: string;
  priority: "NORMAL" | "URGENT";
  requestedBy: string;
  requestedById: string;
  requestedAt: string;
  cyberUnit: string;
  cyberUnitId: string;
  status: CyberRequestStatus;
  requestDocuments: CyberAttachment[];
  proformaDocument?: {
    id: string;
    title: string;
    fileName: string;
    dataUrl: string;
    uploadedAt: string;
    uploadedBy: string;
  };
  replyNote?: string;
  replyDocuments?: CyberAttachment[];
  repliedBy?: string;
  repliedAt?: string;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  forwardedBySho?: string;
  forwardedByShoId?: string;
  forwardedByShoAt?: string;
  forwardedToRole?: "ASP" | "SP";
  rejectionReason?: string;
  timeline: CyberRequestTimelineEvent[];
  auditTrail: CyberRequestAuditEntry[];
  createdAt: string;
  updatedAt: string;
}
