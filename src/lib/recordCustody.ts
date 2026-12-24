export type CustodyUnit = { id: string; name: string; district: string };

export type RecordTransferOfficer = {
  id: string;
  name: string;
  role?: string;
  rank?: string;
  pno?: string;
};

export type RecordTransfer = {
  id: string;
  from: CustodyUnit;
  to: CustodyUnit;
  reason: string;
  requestedBy: string;
  requestedByName?: string;
  requestedAt: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  transferType?: 'DIRECT' | 'REQUEST';
  fromOfficer?: RecordTransferOfficer;
  markedTo?: RecordTransferOfficer;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
};

export interface TransferableRecord {
  custodyUnit?: CustodyUnit;
  recordTransfers?: RecordTransfer[];
}

export function currentJurisdiction(record: TransferableRecord & { policeStation?: string; district?: string }) {
  return record.custodyUnit
    ? { policeStation: record.custodyUnit.name, district: record.custodyUnit.district }
    : record;
}
