// Cyber Cell Requests - a data requisition an IO sends to the district cyber cell
// for an FIR or a complaint, together with the cyber cell's reply files.

export type CyberProformaType = "CDR" | "NATGRID" | "OTHER";

export type CyberRequestStatus = "SENT" | "ACKNOWLEDGED" | "REPLIED" | "CLOSED" | "REJECTED";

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
  rejectionReason?: string;
  timeline: CyberRequestTimelineEvent[];
  auditTrail: CyberRequestAuditEntry[];
  createdAt: string;
  updatedAt: string;
}
