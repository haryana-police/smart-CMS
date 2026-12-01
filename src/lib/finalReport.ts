import type { ComplaintReportItem, FIRItem } from '@/types';
import { generateIIFVChargesheetHtml } from '@/utils/iifvChargesheetGenerator';
import type { AccusedChargesheetDetails } from '@/lib/accusedChargesheet';
import { initialAccusedChargesheet } from '@/lib/accusedChargesheet';
import { firReportAccused, firReportWitnesses } from '@/lib/firReportAccused';

export function finalReportChiState(data?: FinalReportData): 'COMPLETED' | 'PARTIAL' {
  const complete = data?.formType === 'CHARGESHEET'
    ? data.chargeSheetType === 'Complete'
    : data?.investigationStatus === 'Completed';
  return complete ? 'COMPLETED' : 'PARTIAL';
}

export interface FinalReportData {
  autoFilled?: Record<string, string>;
  uploadedFiles?: Array<{ id: string; name: string; type: string; size: number; dataUrl: string }>;
  schemaVersion: 1;
  reportNo: string;
  reportDate: string;
  formType: string;
  chargeSheetType: string;
  finalReportReason: string;
  finalReportReasonDetails: string;
  judicialCustody: string;
  pendingAccused: string;
  pendingDocuments: string;
  limitationPeriod: string;
  investigationStatus: string;
  dispatchDate: string;
  courtType: string;
  judgeName: string;
  caseType: string;
  labAnalysis: string;
  briefFacts: string;
  prosecutorApproved: string;
  approvalDate: string;
  noticeServed: string;
  noticeDate: string;
  enclosureNotes: string;
  enclosureCount?: string;
  accused: Array<{ accusedId: string; name: string; relation: string; relativeName: string; action: string; status: string; chargesheetDetails?: AccusedChargesheetDetails; draftRevision?: number }>;
  witnesses: Array<{ selected: boolean; name: string; relation: string; relativeName: string; dob: string; occupation: string; evidence: string; address: string; statement: string }>;
  properties: Array<{ type: string; description: string; value: string; recoveredFrom: string; disposal: string }>;
  enclosures: Array<{ selected: boolean; fileName: string; module: string; registrationNo: string; date: string; documentId?: string }>;
}

export function nextFinalReportNumber(fir: FIRItem, reportDate?: string): string {
  const isoDate = reportDate || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const yy = /^\d{4}/.test(isoDate) ? isoDate.slice(2, 4) : String(new Date().getFullYear()).slice(-2);
  const existingReports = fir.reports || [];
  let maxSeq = existingReports.length;
  for (const r of existingReports) {
    const no = String(r.finalReportData?.reportNo || '');
    const m = no.match(/^(\d+)\s*\/\s*(\d{2,4})$/);
    if (m) {
      const seq = parseInt(m[1], 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${String(maxSeq + 1).padStart(3, '0')}/${yy}`;
}

export function initialFinalReport(fir: FIRItem): FinalReportData {
  const reportDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const reportNo = nextFinalReportNumber(fir, reportDate);
  const data: FinalReportData = {
    schemaVersion: 1, reportNo, reportDate,
    formType: '', chargeSheetType: '', finalReportReason: '', finalReportReasonDetails: '', judicialCustody: '', pendingAccused: '', pendingDocuments: '',
    limitationPeriod: '', investigationStatus: '', dispatchDate: '', courtType: '', judgeName: '', caseType: '',
    labAnalysis: '', briefFacts: fir.briefFacts || fir.incidentDetails || '', prosecutorApproved: '', approvalDate: '', noticeServed: '', noticeDate: '', enclosureNotes: '',
    accused: firReportAccused(fir).map(({ source: _source, ...person }) => ({
      ...person,
      chargesheetDetails: initialAccusedChargesheet(fir, person),
    })),
    witnesses: firReportWitnesses(fir).map(({ source: _source, ...person }) => person),
    properties: (fir.propertiesList || []).map(p => ({
      type: p.propertyType,
      description: p.description,
      value: p.estimatedValue == null ? '' : String(p.estimatedValue),
      recoveredFrom: [
        (p as any).recoveredFrom || (fir as any).seizureFormData?.personName,
        p.recoveredAt || (fir as any).seizureFormData?.seizurePlace,
      ].filter(Boolean).join(' — '),
      disposal: p.status || '',
    })),
    enclosures: (fir.documents || []).map(d => ({ selected: false, documentId: d.id, fileName: d.fileName || d.title, module: d.category, registrationNo: '', date: d.uploadedAt?.slice(0, 10) || '' })),
  };
  const autoFilled: Record<string, string> = {};
  if (data.reportNo) autoFilled.reportNo = 'FIR';
  if (data.briefFacts) autoFilled.briefFacts = 'FIR';
  for (const key of ['accused', 'witnesses', 'properties', 'enclosures'] as const) {
    data[key].forEach((row, index) => {
      for (const [field, value] of Object.entries(row)) if (typeof value === 'string' && value && !['action', 'accusedId', 'documentId'].includes(field)) autoFilled[`${key}.${index}.${field}`] = 'FIR';
    });
  }
  data.autoFilled = autoFilled;
  return data;
}

export function validateFinalReport(data: FinalReportData): string[] {
  const errors: string[] = [];
  const required = { reportNo: 'Report number', reportDate: 'Report date', formType: 'Type of final form', judicialCustody: 'Judicial custody', pendingAccused: 'Pending accused count', pendingDocuments: 'Pending documents', investigationStatus: 'Investigation status', courtType: 'Court type', judgeName: 'Name of judge', caseType: 'Case type', briefFacts: 'Brief facts', prosecutorApproved: 'Public prosecutor approval', noticeServed: 'Refer notice served' } as const;
  for (const [key, label] of Object.entries(required)) {
    if (data.formType !== 'CHARGESHEET' && ['judicialCustody', 'pendingAccused', 'pendingDocuments'].includes(key)) continue;
    if (!data[key as keyof typeof required].trim()) errors.push(`${label} is required.`);
  }
  if (data.pendingAccused && !/^\d+$/.test(data.pendingAccused)) errors.push('Pending accused count must be a whole number.');
  if (data.enclosureCount && !/^\d+$/.test(data.enclosureCount)) errors.push('No. of enclosures must be a non-negative whole number.');
  if (data.formType === 'CHARGESHEET' && !data.chargeSheetType) errors.push('Chargesheet / challan type is required.');
  if (data.formType && data.formType !== 'CHARGESHEET') {
    if (!data.finalReportReason.trim()) errors.push('Final report reason is required.');
    if (data.finalReportReason === 'FR Unoccured/Cancellation' && !data.finalReportReasonDetails.trim()) errors.push('Final report reason details are required.');
  }
  if (data.prosecutorApproved === 'Yes' && !data.approvalDate) errors.push('Date of approval is required.');
  if (data.noticeServed === 'Yes' && !data.noticeDate) errors.push('Date of sending notice is required.');
  if (data.formType === 'CHARGESHEET' && data.accused.some(a => !a.name.trim() || !a.action)) errors.push('Select an action for each named accused.');
  if (data.witnesses.some(w => w.selected && (!w.name.trim() || !w.evidence.trim()))) errors.push('Selected witnesses need a name and type of evidence.');
  if (data.enclosures.some(e => e.selected && !e.fileName.trim())) errors.push('Selected enclosures need a file name.');
  return errors;
}

const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export function toStatutoryFinalReport(fir: FIRItem, data: FinalReportData) {
  const actRows = fir.actsAndSectionsList?.length
    ? fir.actsAndSectionsList.map(({ act, sections }, index) => ({ sNo: index + 1, act, sections }))
    : [{ sNo: 1, act: fir.majorAct || '—', sections: fir.actsAndSections || '—' }];
  const fmtDmy = (val?: string) => { const s = String(val || '').trim(); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : s; };
  return {
    court: `${data.courtType} — ${data.judgeName}`, district: fir.district, ps: fir.policeStation,
    year: String(fir.firYear || ''), firNo: fir.firNumber, firDate: fmtDmy(fir.firDate),
    reportNo: data.reportNo, reportDate: fmtDmy(data.reportDate), actRows, finalFormType: data.formType === 'CHARGESHEET' ? data.formType : [data.formType, [data.finalReportReason, data.finalReportReasonDetails].filter(Boolean).join(': ')].filter(Boolean).join(' — '),
    ifFirUnoccurred: '—', ifChargeSheet: data.formType === 'CHARGESHEET' ? data.chargeSheetType : '—', ioName: fir.assignedIoName || '—', ioRank: fir.assignedIoRank || '—', ioNo: fir.assignedIoPno || fir.assignedIoBeltNumber || '—',
    complainantName: fir.complainantName, complainantFather: fir.complainantRelativeName || fir.complainantFatherSpouse || '—',
    propertyRows: data.properties.map((p, i) => ({ sNo: i + 1, propertyDescription: [p.type, p.description].filter(Boolean).join(': ') || '—', estimatedValue: p.value, psPropertyRegisterNo: '', fromWhomWhereRecovered: p.recoveredFrom, disposal: p.disposal })),
    accusedPersonList: data.accused.filter(a => a.action === 'ChargeSheeted').map((a, i) => {
      const details = a.chargesheetDetails, person = details?.personal.information, bailer = details?.bailer.information;
      const addressText = (value?: Record<string, string>) => value ? Object.values(value).filter(Boolean).join(', ') : '';
      const detailedAddresses = details ? (['presentAddress', 'permanentAddress'] as const).map((kind, index) => ({
        sNo: index + 1,
        addressType: kind === 'presentAddress' ? 'Present' : 'Permanent',
        address: addressText(details.personal[kind]),
        whetherVerified: details.general.verified,
      })).filter(row => row.address) : [];
      const sourceAccused = fir.accusedList.find(x => x.id === a.accusedId) ?? fir.accusedList.find(x => !x.id && x.name === a.name);
      return {
      sNo: i + 1, name: a.name, whetherVerified: details?.general.verified || '', husbandFatherName: person?.relativeName || a.relativeName,
      dateOrYearOfBirth: person?.dob || person?.birthYear || person?.ageYears || '', sex: person?.gender || '', nationality: person?.nationality || '', passportNo: details?.personal.identifications.find(id => id.type.toLowerCase() === 'passport')?.number || '', passportDateOfIssue: person?.passportIssueDate || '', passportPlaceOfIssue: person?.passportIssuePlace || '', religion: person?.religion || '', scStObc: person?.category || '', occupation: person?.occupation || '',
      addresses: detailedAddresses.length ? detailedAddresses : [{ sNo: 1, addressType: '', address: sourceAccused?.address || '', whetherVerified: '' }],
      regularCriminalNo: details?.general.regularCrimeNo || '', dateOfArrest: details?.general.arrestDate || (sourceAccused as any)?.arrestDate || '', dateOfReleaseOnBail: details?.general.bailDate || '', dateForwardedToCourt: details?.general.courtForwardedDate || '', underActsSections: details ? details.acts.filter(act => act.selected).map((act, index) => ({ sNo: index + 1, act: act.act, sections: act.sections })) : actRows,
      bailerName: bailer ? [bailer.firstName, bailer.middleName, bailer.lastName].filter(Boolean).join(' ') : '', bailerFatherHusbandName: bailer?.relativeName || '', bailerOccupation: bailer?.occupation || '', bailerAddresses: details ? [{ sNo: 1, addressType: 'Present', address: addressText(details.bailer.presentAddress) }] : [],
      identificationDob: person?.dob || '', identificationUid: person?.uid || '', otherIdProofs: details?.personal.identifications.map((id, index) => ({ sNo: index + 1, idType: id.type, idNumber: id.number })) || [],
      previousConvictions: details?.convictions.map((record, index) => ({ sNo: index + 1, firNo: record.firNo, state: record.state, district: record.district, policeStation: record.policeStation, descriptionOfCase: record.description, convictionAcquittal: record.outcome })) || [], statusOfAccused: details?.general.status || a.status,
    }; }),
    accusedNotChargeSheeted: data.accused.filter(a => a.action === 'Not ChargeSheeted').map(a => { const rel = [a.relation, a.relativeName].filter(Boolean).join(': '); return `${a.name}${rel ? ` (${rel})` : ''}${a.status ? ` — ${a.status}` : ''}`; }).join('\n') || '—',
    witnessesList: data.witnesses.filter(w => w.selected).map((w,i) => { const rel = [w.relation, w.relativeName].filter(Boolean).join(': '); return `${i+1}. ${w.name}${rel ? ` (${rel})` : ''}${w.dob ? ` | DOB: ${fmtDmy(w.dob)}` : ''}${w.occupation ? ` | ${w.occupation}` : ''}${w.evidence ? ` | Evidence: ${w.evidence}` : ''}${w.address ? ` | ${w.address}` : ''}${w.statement ? ` | ${w.statement}` : ''}`; }).join('\n') || '—',
    falseFirAction: data.formType !== 'CHARGESHEET' && data.finalReportReason === 'False complaint' ? data.finalReportReasonDetails : '—', labAnalysis: data.labAnalysis || '—',
    briefFacts: `${data.briefFacts}\n\nInvestigation status: ${data.investigationStatus}\nJudicial custody: ${data.judicialCustody}\nAccused pending arrest / role verification: ${data.pendingAccused}\nPending documents: ${data.pendingDocuments}\nLimitation period: ${data.limitationPeriod || '—'}\nCase type: ${data.caseType}\nApproved by Public Prosecutor: ${data.prosecutorApproved}${data.prosecutorApproved === 'Yes' ? `; Date: ${data.approvalDate}` : ''}`,
    referNoticeServed: data.noticeServed, referNoticeDate: data.noticeServed === 'Yes' ? data.noticeDate : '', referNoticeAck: '', despatchedOn: data.dispatchDate,
    noOfEnclosures: data.enclosureCount || String(data.enclosures.filter(e => e.selected).length),
    listOfEnclosures: [data.enclosureNotes, ...data.enclosures.filter(e => e.selected).map((e,i) => `${i+1}. ${e.fileName} | ${e.module} | Reg No: ${e.registrationNo} | Date: ${e.date}`)].filter(Boolean).join('\n') || '—',
    shoName: '', shoRank: '', shoNo: '',
  };
}

export function finalReportHtml(fir: FIRItem, data: FinalReportData): string {
  // Escape strings at the generator boundary; the shared JSX preview escapes them through React.
  const escaped = JSON.parse(JSON.stringify(toStatutoryFinalReport(fir, data)), (_key, value) => typeof value === 'string' ? escape(value) : value);
  return generateIIFVChargesheetHtml(escaped);
}

export function buildFinalReport(fir: FIRItem, data: FinalReportData, author: { id: string; name: string }, existing?: ComplaintReportItem, previewHtml?: string): ComplaintReportItem {
  const errors = validateFinalReport(data);
  if (errors.length) throw new Error(errors.join(' '));
  const html = previewHtml || finalReportHtml(fir, data);
  const now = new Date().toISOString();
  return {
    ...existing, id: existing?.id || `final-${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`, complaintId: fir.id,
    title: `Final Report / IIF-V — ${data.reportNo}`, reportType: data.formType, reportTypeLabel: 'Final Report (IIF-V)',
    dispatchNo: data.reportNo, generatedDate: data.reportDate, officerName: author.name, createdBy: existing?.createdBy || author.id,
    createdAt: existing?.createdAt || now, updatedAt: now, lastModifiedBy: author.id,
    content: data.briefFacts, conclusionSummary: data.briefFacts, contentHtml: html,
    finalReportData: structuredClone(data), fileName: `Final_Report_${data.reportNo.replace(/[^a-z0-9_-]/gi, '_')}.html`,
    dataUrl: `data:text/html;charset=utf-8,${encodeURIComponent(html)}`, fileFormat: 'HTML', status: 'Finalized',
    sentToSho: false, isSentToSho: false, sentToShoAt: undefined, sentToShoBy: undefined,
    finalReportWorkflow: { state: 'SAVED' },
    versionNumber: (existing?.versionNumber || 0) + 1,
  };
}
