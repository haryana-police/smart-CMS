import { isMhcOrMmRole, isSpOrUnallottedDsp } from "@/lib/officerRoles";
import { caseStoreFreshVersion, caseStoreVersion, readCaseRecords, readCaseRecordsByIds, usesPostgresStore, withCaseRecordTransaction, writeCaseRecords, writeCaseRecordSubset } from "@/lib/runtimeJsonStore";
import type { Prisma } from "@prisma/client";
import { readMasterLocationReferences } from "@/services/masterLocationReferences";
import {findLinkedFirForComplaint} from "@/services/firRepository";
import {
  storeComplaintAttachments,
  stripComplaintAttachmentDataUrls,
  withComplaintAttachmentUrls,
} from "@/services/complaintAttachmentStore";
import { isDeepStrictEqual } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import {z} from 'zod';
const sameJsonValue = (left: unknown, right: unknown) =>
  isDeepStrictEqual(
    left === undefined ? null : JSON.parse(JSON.stringify(left)),
    right === undefined ? null : JSON.parse(JSON.stringify(right))
  );
import type {ComplaintItem,ComplaintAuditRecord,ReassignmentRecord,UserSession} from '@/types';
import {officerAssignmentMatches, type AssignmentReleaseMeta, type AssignmentReleaseResult} from '@/lib/officerAssignment';
import {canViewComplaint,isShoOrSuperior,canDeleteDocument,canEditDocument,isUserAssignedEo,isComplaintAssignedToEo} from '@/utils/complaintPermissions';
import {stabilizeComplaint,computeDaysPending} from '@/lib/complaintIntegrity';
import {complaintRegistrationSchema} from '@/lib/validations/complaint';
import {nextComplaintNumber} from '@/lib/complaintNumber';
import { isRecordCreator } from '@/lib/recordOwnership';
import { getActiveStationOfficers } from '@/services/accountMasterService';
const file=path.join(process.cwd(),'prisma','complaints-store.json');
export class ComplaintAccessError extends Error{}
export class ComplaintConflict extends Error{}
const item=z.object({id:z.string().min(1).max(200),complaintNumber:z.string().min(1).max(200),policeStation:z.string().min(1).max(200),district:z.string().min(1).max(200),complainantName:z.string().min(1).max(500),status:z.enum(['NOT_ASSIGNED','PENDING','COMPLETE','Complete','Pending','FIR_RECOMMEND','FIR Recommend','FIR_REGISTER','FIR Register','FIR_REGISTERED','FIR Registered','CORRECTION_REQUIRED','Correction Required','REGISTERED','ASSIGNED_TO_EO','ENQUIRY_IN_PROGRESS','INTERIM_REPORT_SUBMITTED','REPORT_SUBMITTED','PENDING_SHO_REVIEW','RECOMMENDED_FOR_FIR','DISPOSED_MUTUAL_ACCORD','DISPOSED_CIVIL_NATURE','DISPOSED_UNSUBSTANTIATED','TRANSFERRED_OTHER_PS']),createdAt:z.string().refine(v=>Number.isFinite(Date.parse(v)),'Invalid registration timestamp'),updatedAt:z.string().refine(v=>Number.isFinite(Date.parse(v)),'Invalid update timestamp')}).passthrough();
const row=z.object({id:z.string().min(1).max(200)}).passthrough();
const complaintInput=item.extend({attachments:z.array(row.extend({name:z.string(),dataUrl:z.string().optional()})).optional(),documents:z.array(row.extend({fileName:z.string()})).optional(),reports:z.array(row.extend({title:z.string()})).optional(),enquiryNotes:z.array(row).optional(),timeline:z.array(row).optional(),auditTrail:z.array(row).optional(),accusedList:z.array(z.object({id:z.string().optional(),name:z.string()}).passthrough()).optional()});
const request=z.object({operation:z.string().min(1),changes:z.array(z.object({complaint:complaintInput,expectedVersion:z.number().int().nonnegative()})).min(1).max(100)});
export async function readComplaints(db?: Prisma.TransactionClient):Promise<ComplaintItem[]>{
 try{const parsed=await readCaseRecords<ComplaintItem>('complaints',file,db);if(!Array.isArray(parsed))throw new Error('Invalid complaint store');const locations = await readMasterLocationReferences(db); return parsed.map(c=>withComplaintAttachmentUrls(stabilizeComplaint(locations.caseRecord(c, 'name'))));}
 catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return [];throw e;}
}

// Read-only list APIs share one parsed copy per store version.
let complaintReadCache:{version:number,records:ComplaintItem[]}|null=null;
export async function readComplaintsCached():Promise<ComplaintItem[]>{
 const version=await caseStoreFreshVersion('complaints');
 if(complaintReadCache&&complaintReadCache.version===version)return complaintReadCache.records;
 const records=await readComplaints();
 complaintReadCache={version,records};
 return records;
}
function patchComplaintReadCache(updated:ComplaintItem[]){
 if(!complaintReadCache||!updated.length)return;
 const byId=new Map(updated.map(r=>[r.id,r]));
 const next=complaintReadCache.records.map(r=>byId.get(r.id)??r);
 const existingIds=new Set(complaintReadCache.records.map(r=>r.id));
 for(const r of updated){if(!existingIds.has(r.id))next.unshift(r);}
 complaintReadCache={version:caseStoreVersion('complaints'),records:next};
}
function authorize(user:UserSession,next:ComplaintItem,old?:ComplaintItem,registeredFir=false){
  // Developer Admin (SUPER_ADMIN) has full override across every module.
  if(user.role==='SUPER_ADMIN')return;
  const canRegisterOrAssign = user.role === 'SHO' || user.id === 'usr_sho_1' || user.role === 'DSP_SUBDIV' || isSpOrUnallottedDsp(user);
  if(!old){if(user.unitId && user.role==='DSP_SUBDIV' && user.jurisdictionUnits?.length && !canViewComplaint(user,next).allowed)throw new ComplaintAccessError('Registration outside your subdivision.');if(!canRegisterOrAssign&&(next.assignedEoId||next.assignedEoName||next.assignedEoPno))throw new ComplaintAccessError('Only the SHO, SP, or authorized supervisory officer can assign an EO.');if(next.shoDecision||next.shoApprovedAt||next.isFirApprovedBySho||next.isSentToSho||next.isSentToSo||next.soDecision||next.isFirApprovedBySo)throw new ComplaintAccessError('New complaints must start at intake without approval.');if(!canRegisterOrAssign)throw new ComplaintAccessError('Only the SHO, SP, or authorized supervisory officer can register complaints.');if(user.role!=='SUPER_ADMIN'&&(user.district!==next.district||(!isShoOrSuperior(user.role)||user.role==='SHO')&&user.stationName!==next.policeStation))throw new ComplaintAccessError('Registration outside your jurisdiction.');return;}
 // The officer who entered this complaint can always correct its content.
 const creator=Boolean(old&&isRecordCreator(user,old));
 if(!canViewComplaint(user,old).allowed&&!creator)throw new ComplaintAccessError('Complaint access denied.');
  if(old.policeStation!==next.policeStation||old.district!==next.district||old.complaintNumber!==next.complaintNumber)throw new ComplaintAccessError('Complaint identity and source jurisdiction cannot be overwritten.');
 if(!canRegisterOrAssign&&['assignedEoId','assignedEoName','assignedEoPno','assignedEoRank','assignedEoBeltNumber','assignedEoPhone','assignedEoRole','assignedAt','assignedDirections'].some(key=>!sameJsonValue((old as unknown as Record<string,unknown>)[key]??null,(next as unknown as Record<string,unknown>)[key]??null)))throw new ComplaintAccessError('Only the SHO, SP, or authorized supervisory officer can assign or change the Enquiry Officer.');
 if(registeredFir && isMhcOrMmRole(user.role)){
  const allowed=new Set(['isFirRegistered','firNumber','firDate','firRegisteredBy','firRegisteredAt','firSections','status','workflowState','shoActionRequired','updatedAt','auditTrail','timeline']);
  for(const key of new Set([...Object.keys(old),...Object.keys(next)]))if(!allowed.has(key)&&!sameJsonValue(old[key as keyof ComplaintItem],next[key as keyof ComplaintItem]))throw new ComplaintAccessError('Only the saved FIR registration may be linked at this stage.');
  if(next.status!=='FIR_REGISTERED'||next.workflowState!=='FIR_REGISTERED')throw new ComplaintAccessError('Invalid FIR registration transition.');
  return;
 }
 if(!isShoOrSuperior(user.role)){
  if(creator){
   // Creator content edit: workflow, approval, assignment and identity fields
   // stay controlled by the supervisory workflow.
   const blocked=new Set(['status','workflowState','isSentToSho','sentToShoAt','sentToShoBy','shoActionRequired','isReportViewedBySho','shoReportViewedAt','isRecommendedForFir','recommendedAction','shoDecision','shoApprovedAt','shoDecisionBy','shoDecisionAt','isFirApprovedBySho','isSentToSo','soDecision','isFirApprovedBySo','isFirRegistered','firNumber','firDate','firRegisteredBy','firRegisteredAt','firSections','assignedEoId','assignedEoName','assignedEoRank','assignedEoPno','assignedEoBeltNumber','assignedEoPhone','assignedEoRole','assignedAt','assignedDirections','assignedRosterDuty','createdById','createdByName','registeredBy','mhcName','mhcRank','mhcBeltNumber','mhcPhone','complaintNumber','policeStation','district']);
   for(const k of new Set([...Object.keys(old),...Object.keys(next)]))if(blocked.has(k)&&!sameJsonValue(old[k as keyof ComplaintItem],next[k as keyof ComplaintItem]))throw new ComplaintAccessError('Only supervisory officers can change workflow, approval or identity fields.');
  } else {
   const intake=isMhcOrMmRole(user.role)&&!isComplaintAssignedToEo(old);
   if(intake){const allowed=new Set(['documents','attachments','timeline','auditTrail','updatedAt','daysPending']);for(const k of new Set([...Object.keys(old),...Object.keys(next)]))if(!allowed.has(k)&&!sameJsonValue(old[k as keyof ComplaintItem],next[k as keyof ComplaintItem]))throw new ComplaintAccessError('Intake officers can only attach intake documents before assignment.');}
   else if(user.role!=='ENQUIRY_OFFICER'||!isUserAssignedEo(user,old))throw new ComplaintAccessError('Only assigned EO or supervisory officers can update this complaint.');
   const isEoSubmittingToSho =
     next.isSentToSho === true &&
     ['REPORT_SUBMITTED','RECOMMENDED_FOR_FIR'].includes((next.status||'').toUpperCase().replaceAll(' ','_')) &&
     ['SENT_TO_SHO','FIR_RECOMMENDED'].includes(next.workflowState||'');
   const allowed=new Set(['status','workflowState','isSentToSho','sentToShoAt','sentToShoBy','shoActionRequired','isReportViewedBySho','shoReportViewedAt','isRecommendedForFir','recommendedAction','reports','documents','attachments','enquiryNotes','auditTrail','timeline','confidentialDossier','updatedAt','daysPending','legalAnalysis','investigationSummary']);
   if(isEoSubmittingToSho){
    for(const k of ['progressReportRequested','shoDecision','shoDecisionAt','shoDecisionBy','rejectionReason','rejectionAt','rejectionBy'])allowed.add(k);
   }
   const keys=new Set([...Object.keys(old),...Object.keys(next)]);
   for(const k of keys)if(!allowed.has(k)&&!k.startsWith('eo')&&!sameJsonValue(old[k as keyof ComplaintItem],next[k as keyof ComplaintItem]))throw new ComplaintAccessError('Supervisory authority required.');
   if(isEoSubmittingToSho){
    if(next.progressReportRequested===true)throw new ComplaintAccessError('Only SHO can request progress report.');
    if(next.shoDecision!=null||next.shoDecisionAt!=null||next.shoDecisionBy!=null||next.rejectionReason!=null||next.rejectionAt!=null||next.rejectionBy!=null)throw new ComplaintAccessError('Only SHO can record supervisory decision.');
   }
   if(Boolean(old.isReportViewedBySho)!==Boolean(next.isReportViewedBySho)&&!(isEoSubmittingToSho&&!next.isReportViewedBySho))throw new ComplaintAccessError('Only SHO can record report viewing.');
   if(!sameJsonValue(old.shoActionRequired??null,next.shoActionRequired??null)&&!(isEoSubmittingToSho&&next.shoActionRequired===true))throw new ComplaintAccessError('Only SHO can update SHO action required.');
   if(old.shoReportViewedAt!==next.shoReportViewedAt&&next.shoReportViewedAt)throw new ComplaintAccessError('Only SHO can record report viewing.');
   if(old.status!==next.status&&['COMPLETE','FIR_REGISTERED','FIR_REGISTER','DISPOSED_MUTUAL_ACCORD','DISPOSED_CIVIL_NATURE','DISPOSED_UNSUBSTANTIATED'].includes(next.status.toUpperCase().replaceAll(' ','_')))throw new ComplaintAccessError('Only supervisory officers can finalize complaints.');
   if(old.workflowState!==next.workflowState&&['COMPLETE','FIR_REGISTERED','FIR_REGISTRATION_PENDING','FIR_REGISTER'].includes(next.workflowState||''))throw new ComplaintAccessError('Only supervisory officers can finalize complaints.');
  }
 }
 for(const field of ['documents','reports'] as const){for(const doc of old[field]||[]){const list=next[field] as unknown[] as {id:string}[];const updated=list.find(d=>d.id===doc.id);if(!updated){if(!canDeleteDocument(user,doc,old).allowed)throw new ComplaintAccessError(`Only the original creator may delete this document/report (${doc.fileName||doc.id}).`);continue;}const before={...doc} as Record<string,unknown>,after={...updated} as Record<string,unknown>;for(const k of ['sentToSho','sentToShoAt','sentToShoBy','status','dataUrl','fileUrl']){delete before[k];delete after[k];}const diffKeys=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>!sameJsonValue((before as Record<string,unknown>)[k]??null,(after as Record<string,unknown>)[k]??null));const meaningfullyChanged=diffKeys.length>0;if(!meaningfullyChanged&&!canEditDocument(user,doc,old).allowed){const at=list.findIndex(d=>d.id===doc.id);list[at]={...doc};}else if(meaningfullyChanged&&!canEditDocument(user,doc,old).allowed){const diffValues=Object.fromEntries(diffKeys.map(k=>[k,{stored:JSON.stringify((before as Record<string,unknown>)[k]??null)?.slice(0,80),incoming:JSON.stringify((after as Record<string,unknown>)[k]??null)?.slice(0,80)}]));console.error('[complaints] creator-only edit blocked:',{field,docId:doc.id,fileName:doc.fileName,creator:doc.createdByUserId,actor:user.id,diffKeys,diffValues});throw new ComplaintAccessError(`Only the original creator may edit this document/report (${doc.fileName||doc.id}). Changed fields: ${diffKeys.join(', ')||'content'}.`);}}}
}
async function withLock<T>(fn:(db?: Prisma.TransactionClient)=>Promise<T>):Promise<T>{
 if (usesPostgresStore()) return withCaseRecordTransaction('complaints', fn);
 await fs.mkdir(path.dirname(file),{recursive:true});const lock=file+'.lock';let handle;
 for(let i=0;i<100;i++){try{handle=await fs.open(lock,'wx');break;}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;await new Promise(r=>setTimeout(r,25));}}
 if(!handle)throw new ComplaintConflict('Another save is in progress. Retry shortly.');
 try{return await fn();}finally{await handle.close();await fs.unlink(lock);}
}
export async function saveComplaintChanges(input:unknown,user:UserSession){
 const body=request.parse(input);
 if(new Set(body.changes.map(c=>c.complaint.id)).size!==body.changes.length)throw new ComplaintConflict('Duplicate complaint IDs in save request.');
 const saved = await withLock(async db=>{
 const ids=body.changes.map(c=>c.complaint.id);
 const locations = await readMasterLocationReferences(db);
 const existingRows = await readCaseRecordsByIds<ComplaintItem>('complaints', ids, file, db);
 const oldById = new Map(existingRows.map(c => [c.id, stabilizeComplaint(locations.caseRecord(c, 'name'))]));
 const hasCreates = body.changes.some(c => !oldById.has(c.complaint.id));
 const list = hasCreates ? await readComplaints(db) : [];
 const savedBatch:ComplaintItem[]=[];
 for(const change of body.changes){let next=change.complaint as unknown as ComplaintItem;const old=oldById.get(next.id);
 const linkedForRegister = body.operation==='registerFir' && old
   ? await findLinkedFirForComplaint(old.id, old.policeStation, old.district, db)
   : undefined;
 const registeredFir = Boolean(linkedForRegister && linkedForRegister.firNumber === next.firNumber);
 next={...next,custodyUnit:old?.custodyUnit,recordTransfers:old?.recordTransfers};
 if(!Array.isArray(next.attachments)&&Array.isArray(old?.attachments))next={...next,attachments:old.attachments};
 authorize(user,next,old,registeredFir);
 if((old?.persistenceVersion||0)!==change.expectedVersion)throw new ComplaintConflict('Complaint changed on another device. Reload and retry.');
 const assignmentChanged = next.assignedEoId !== old?.assignedEoId ||
   next.assignedEoPno !== old?.assignedEoPno || next.assignedEoName !== old?.assignedEoName;
 const station = old?.custodyUnit?.name || next.policeStation;
 const district = old?.custodyUnit?.district || next.district;
 if (db && assignmentChanged && (next.assignedEoId || next.assignedEoPno || next.assignedEoName)) {
   const isSupervisorySelfAssign =
     (user.role === 'DSP_SUBDIV' || user.role === 'SP_DISTRICT' || user.role === 'ASP' || user.role === 'SUPER_ADMIN') &&
     next.assignedEoId === user.id &&
     next.assignedEoPno === user.pno;
   if (isSupervisorySelfAssign) {
     next = {...next, assignedEoName: user.name, assignedEoRank: user.rankDisplay || user.rank,
       assignedEoBeltNumber: user.beltNumber};
   } else {
     const officer = (await getActiveStationOfficers(station, district)).find(account =>
       account.id === next.assignedEoId && account.role === 'ENQUIRY_OFFICER' && account.pno === next.assignedEoPno);
     if (!officer) {
       throw new ComplaintAccessError('Select an active EO/IO from the complaint’s current station.');
     }
     next = {...next, assignedEoName: officer.fullName, assignedEoRank: officer.rankDisplay || officer.rank,
       assignedEoBeltNumber: officer.beltNumber, assignedEoPhone: officer.mobileNumber};
   }
 }
 if(!old){
  if (next.submissionToken) {
    const existingToken = list.find(c => c.submissionToken && c.submissionToken === next.submissionToken);
    if (existingToken) {
      savedBatch.push(existingToken);
      continue;
    }
  }
  const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
  const existingDuplicate = list.find(c => {
    if (c.policeStation !== next.policeStation || c.district !== next.district) return false;
    if (c.complainantMobile !== next.complainantMobile) return false;
    if (c.complainantName?.trim().toLowerCase() !== next.complainantName?.trim().toLowerCase()) return false;
    const cSubject = (c.subject || c.complaintSubject || "").trim().toLowerCase();
    const nSubject = (next.subject || next.complaintSubject || "").trim().toLowerCase();
    if (cSubject !== nSubject) return false;
    const t = new Date(c.createdAt).getTime();
    return !isNaN(t) && t >= tenMinutesAgo;
  });
  if (existingDuplicate) {
    savedBatch.push(existingDuplicate);
    continue;
  }
  const year=Number(next.createdAt.slice(0,4));if(!Number.isInteger(year)||year<1900||year>new Date().getFullYear()+1)throw new Error('Invalid registration date');complaintRegistrationSchema.parse(next);
 const number=nextComplaintNumber(list,year,next.policeStation,next.district);
 if(next.complaintNumber!==number)throw new ComplaintConflict('Complaint number changed. Refresh the register and retry registration.');
 if(next.status!=='REGISTERED'&&next.status!=='FIR_REGISTER')throw new ComplaintAccessError('New complaints must start at intake.');
 const roster = db ? await getActiveStationOfficers(station, district) : [];
 const desk = roster.find(account => account.id === user.id && isMhcOrMmRole(account.role)) ||
   roster.find(account => account.role === 'MHC_GD_INCHARGE') || roster.find(account => account.role === 'MM');
 next={...next,createdById:user.id,createdByName:user.name,registeredBy:user.name,mhcName:desk?.fullName,mhcRank:desk?.rankDisplay || desk?.rank,
   mhcBeltNumber:desk?.beltNumber,mhcPhone:desk?.mobileNumber};
 // Auto-mark supervisory registrations when no manual EO was chosen:
 // - If registered at the officer's default office (e.g., SP Office / DSP office), mark to the registering officer.
 // - If marked to a specific target Police Station, assign to that station's active SHO / Incharge.
 const isSupervisoryCreator = user.role === 'DSP_SUBDIV' || user.role === 'SP_DISTRICT' || user.role === 'ASP' || user.role === 'SUPER_ADMIN';
 const defaultOffice = isSpOrUnallottedDsp(user)
   ? `SP Office ${user.district || ''}`.trim().toLowerCase()
   : (user.stationName || '').trim().toLowerCase();
 if (isSupervisoryCreator && !next.assignedEoId && !next.assignedEoPno) {
   const targetIsDefaultOffice = (next.policeStation || '').trim().toLowerCase() === defaultOffice;
   if (!targetIsDefaultOffice && roster.length > 0) {
     const sho = roster.find(account => account.role === 'SHO');
     if (sho) {
       const nowIso = new Date().toISOString();
       next = {
         ...next,
         assignedEoId: sho.id,
         assignedEoName: sho.fullName,
         assignedEoRank: sho.rankDisplay || sho.rank,
         assignedEoPno: sho.pno,
         assignedEoBeltNumber: sho.beltNumber,
         assignedEoPhone: sho.mobileNumber,
         assignedAt: nowIso,
         assignedDirections: next.assignedDirections || 'Forwarded to Station House Officer / Incharge for necessary action & enquiry.',
         status: 'PENDING',
         workflowState: 'PENDING',
       };
     }
   } else if (targetIsDefaultOffice) {
     const nowIso = new Date().toISOString();
     next = {
       ...next,
       assignedEoId: user.id,
       assignedEoName: user.name,
       assignedEoRank: user.rankDisplay || user.rank,
       assignedEoPno: user.pno,
       assignedEoBeltNumber: user.beltNumber,
       assignedAt: nowIso,
       assignedDirections: next.assignedDirections || 'Registered and retained by the officer for supervision / enquiry.',
       status: 'PENDING',
       workflowState: 'PENDING',
     };
   }
 }}
 const oldDocuments=new Set(old?.documents?.map(d=>d.id)||[]),oldReports=new Set(old?.reports?.map(r=>r.id)||[]);
 next={...next,documents:next.documents?.map(d=>oldDocuments.has(d.id)?d:{...d,createdByUserId:user.id,uploadedBy:user.name}),reports:next.reports?.map(r=>oldReports.has(r.id)?r:{...r,createdByUserId:user.id,officerName:user.name,createdByName:user.name,createdByRole:user.role})};
 const auditIds=new Set(old?.auditTrail?.map(a=>a.id)||[]),timelineIds=new Set(old?.timeline?.map(t=>t.id)||[]);
 next={...next,auditTrail:next.auditTrail?.map(a=>auditIds.has(a.id)?a:{...a,performedBy:user.name,userPno:user.pno,userRole:user.role}),timeline:next.timeline?.map(t=>timelineIds.has(t.id)?t:{...t,officerName:user.name})};
 // Intake/OCR references and recommendations are not proof of FIR registration.
 const linkedFir = linkedForRegister ?? await findLinkedFirForComplaint(next.id, next.policeStation, next.district, db);
 next={...next,isFirRegistered:Boolean(linkedFir)};
 if(linkedFir)next={...next,firNumber:linkedFir.firNumber};
 next=stabilizeComplaint({...next,persistenceVersion:(old?.persistenceVersion||0)+1},old);next.daysPending=computeDaysPending(next);
 if(hasCreates){const idx=list.findIndex(c=>c.id===next.id);if(idx<0)list.unshift(next);else list[idx]=next;}
 savedBatch.push(next);
 }
 let publicBatch=savedBatch;
 if(savedBatch.length){
  const storageBatch=savedBatch.map(record => stripComplaintAttachmentDataUrls(locations.caseRecord(record, 'id')));
  await writeCaseRecordSubset('complaints', file, storageBatch, db);
  // The parent complaint row must exist before the out-of-line attachment
  // rows can satisfy their foreign key, so store the binaries after the upsert.
  for(const record of savedBatch){
   await storeComplaintAttachments(db!, locations.caseRecord(record, 'id'));
  }
  publicBatch=savedBatch.map(record => withComplaintAttachmentUrls(record, true));
 }
 return publicBatch;
 });
 patchComplaintReadCache(saved);
 return saved;
}

export async function saveCrossPsComplaintUpdates(
  ids: string[],
  updater: (byId: Map<string, ComplaintItem>) => ComplaintItem[]
): Promise<ComplaintItem[]> {
  if (!ids.length) return [];
  const saved = await withLock(async (db) => {
    const locations = await readMasterLocationReferences(db);
    const existing = usesPostgresStore()
      ? (await readCaseRecordsByIds<ComplaintItem>('complaints', ids, file, db)).map((c) =>
          withComplaintAttachmentUrls(stabilizeComplaint(locations.caseRecord(c, 'name')))
        )
      : (await readComplaints(db)).filter((c) => ids.includes(c.id));
    const byId = new Map(existing.map((c) => [c.id, c]));
    const updated = updater(byId).map((next) => {
      const old = byId.get(next.id);
      const stabilized = stabilizeComplaint(
        { ...next, persistenceVersion: (old?.persistenceVersion || 0) + 1 },
        old
      );
      stabilized.daysPending = computeDaysPending(stabilized);
      return stabilized;
    });
    if (updated.length) {
      const storageBatch = updated.map((record) =>
        stripComplaintAttachmentDataUrls(locations.caseRecord(record, 'id'))
      );
      await writeCaseRecordSubset('complaints', file, storageBatch, db);
    }
    return updated.map((record) => withComplaintAttachmentUrls(record, true));
  });
  patchComplaintReadCache(saved);
  return saved;
}

export async function updateComplaintTransfer(id: string, update: (record: ComplaintItem) => ComplaintItem) {
  const saved = await withLock(async db => {
    const existing = await readCaseRecordsByIds<ComplaintItem>('complaints', [id], file, db);
    if (!existing.length) return null;
    const locations = await readMasterLocationReferences(db);
    const current = stabilizeComplaint(locations.caseRecord(existing[0], 'name'));
    const next = { ...update(current), persistenceVersion: (current.persistenceVersion || 0) + 1 };
    if (!Array.isArray(next.attachments) && Array.isArray(current.attachments)) next.attachments = current.attachments;
    const stored = stripComplaintAttachmentDataUrls(locations.caseRecord(next, 'id'));
    await writeCaseRecordSubset('complaints', file, [stored], db);
    await storeComplaintAttachments(db!, locations.caseRecord(next, 'id'));
    return withComplaintAttachmentUrls(next, true);
  });
  if (saved) patchComplaintReadCache([saved]);
  return saved;
}

// Complaints whose enquiry is finished never return to the SHO allocation queue.
const RELEASED_TERMINAL_STATUSES = new Set([
  'COMPLETE', 'FIR_REGISTERED', 'DISPOSED_MUTUAL_ACCORD', 'DISPOSED_CIVIL_NATURE',
  'DISPOSED_UNSUBSTANTIATED', 'TRANSFERRED_OTHER_PS',
]);
// Complaints where the assigned EO still has to act: the whole docket returns to
// the unassigned intake state so it reappears in the SHO allocation queue.
const EO_ACTIVE_STATUSES = new Set([
  'ASSIGNED_TO_EO', 'ENQUIRY_IN_PROGRESS', 'INTERIM_REPORT_SUBMITTED',
  'CORRECTION_REQUIRED', 'PENDING', 'NOT_ASSIGNED',
]);
// Complaints already waiting for SHO/SO review keep their workflow state — only
// the stale EO assignment itself is released.
const EO_REVIEW_STATUSES = new Set(['REPORT_SUBMITTED', 'PENDING_SHO_REVIEW', 'RECOMMENDED_FOR_FIR']);

// Releases every complaint still assigned to an officer who left the station
// (transfer, deactivation or deletion). System-level action: it deliberately
// bypasses the per-user authorize() flow the same way updateComplaintTransfer
// does, while keeping the full reassignment history and audit trail.
export async function releaseEoAssignments(
  officer: { id?: string; pno?: string; fullName?: string },
  meta: AssignmentReleaseMeta,
): Promise<AssignmentReleaseResult> {
  return withLock(async db => {
    const records = await readComplaints(db);
    const released: string[] = [];
    const nowIso = new Date().toISOString();
    for (let index = 0; index < records.length; index++) {
      const record = records[index];
      if (!officerAssignmentMatches(officer, { id: record.assignedEoId, pno: record.assignedEoPno, name: record.assignedEoName })) continue;
      const statusKey = (record.status || '').toUpperCase().replaceAll(' ', '_');
      if (RELEASED_TERMINAL_STATUSES.has(statusKey)) continue;
      if (!EO_ACTIVE_STATUSES.has(statusKey) && !EO_REVIEW_STATUSES.has(statusKey)) continue;
      const historyEntry: ReassignmentRecord = {
        id: `reassign_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        complaintId: record.id,
        previousEoId: record.assignedEoId || '',
        previousEoName: record.assignedEoName || 'Previous EO',
        newEoId: '',
        newEoName: 'Pending SHO Allocation',
        reassignedById: 'system',
        reassignedByName: meta.performedBy,
        reassignedByRole: meta.performedByRole,
        reassignedAt: nowIso,
        reason: meta.reason,
        previousDirections: record.assignedDirections,
      };
      const auditEntry: ComplaintAuditRecord = {
        id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        complaintId: record.id,
        action: 'EO_REASSIGNED',
        actionLabel: `Officer transferred — assignment of ${record.assignedEoName || 'the assigned EO'} released (Pending SHO Allocation)`,
        performedBy: meta.performedBy,
        userRole: meta.performedByRole,
        timestamp: nowIso,
        details: `${meta.reason}${meta.transferredTo ? ` New posting: ${meta.transferredTo}.` : ''} The complaint returned to the SHO allocation queue; earlier documents and reports remain intact.`,
      };
      let next: ComplaintItem = {
        ...record,
        assignedEoId: undefined,
        assignedEoPno: undefined,
        assignedEoName: undefined,
        assignedEoRank: undefined,
        assignedEoBeltNumber: undefined,
        assignedEoPhone: undefined,
        assignedAt: undefined,
        assignedDirections: undefined,
        currentComplaintOwnerId: undefined,
        reassignmentHistory: [historyEntry, ...(record.reassignmentHistory || [])],
        auditTrail: [auditEntry, ...(record.auditTrail || [])],
        timeline: [{
          id: auditEntry.id,
          complaintId: record.id,
          title: 'Assigned EO released — officer transferred',
          description: `${meta.reason}${meta.transferredTo ? ` New posting: ${meta.transferredTo}.` : ''} Awaiting fresh SHO allocation.`,
          category: 'ASSIGNMENT',
          officerName: meta.performedBy,
          timestamp: nowIso,
        }, ...(record.timeline || [])],
        updatedAt: nowIso,
      };
      if (EO_ACTIVE_STATUSES.has(statusKey)) {
        next = { ...next, status: 'REGISTERED', workflowState: 'PENDING', isSentToSho: false, shoActionRequired: false };
      }
      records[index] = { ...next, persistenceVersion: (record.persistenceVersion || 0) + 1 };
      released.push(record.complaintNumber);
    }
    if (released.length) {
      const locations = await readMasterLocationReferences(db);
      const storageRecords:ComplaintItem[]=[];
      for(const record of records){
        storageRecords.push(await storeComplaintAttachments(db!, locations.caseRecord(record, 'id')));
      }
      await writeCaseRecords('complaints', file, storageRecords, db);
    }
    return { released: released.length, references: released };
  });
}
