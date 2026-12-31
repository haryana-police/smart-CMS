"use client";
import { firService } from './firService';
import type { FIRItem,UserSession } from '@/types';
import type { SummaryFIRItem } from '@/lib/firSummary';
import { canRegisterFir, isFirVisibleToUser } from '@/lib/firIntegrity';

const writes=['registerFir','synchronizeSourceComplaint','updateFir','saveLegalAnalysis','saveCrimeDetails','issueChallan','recordCourtSubmission','reopenCompletedCase','assignIoWithCourtOrder','assignIo','addCaseDiary','deleteCaseDiary','addDocument','deleteDocument','addReport','deleteReport','submitFinalForm','addAuditRecord','transferMultipleFirsInterState','transferFirInterState','linkMultipleFirs','linkFirs','delinkFirs','linkComplaintToFir','delinkComplaintFromFir'] as const;
type Write=typeof writes[number];
type Persistent=Omit<typeof firService,Write> & {[K in Write]:(...args:Parameters<(typeof firService)[K]>)=>Promise<Awaited<ReturnType<(typeof firService)[K]>>>};
let activeUser:UserSession | undefined;
let queue:Promise<unknown>=Promise.resolve();
let failure='';
let ready=false;
let lastFirEtag='';
const listeners=new Set<()=>void>();
function publish(error=''){failure=error;listeners.forEach(fn=>fn());}
async function request(method='GET',changes?:unknown,opts?:{skipEtag?:boolean;url?:string}){
 const headers:{[key:string]:string}={'Content-Type':'application/json'};
 if(method==='GET'&&!opts?.skipEtag&&!opts?.url&&lastFirEtag)headers['If-None-Match']=lastFirEtag;
 const response=await fetch(opts?.url || '/api/fir/records?view=summary',{method,cache:'no-store',headers,...(changes?{body:JSON.stringify({changes})}:{})});
 if(response.status===304)return null; // register unchanged — keep the in-memory copy
 const etag=response.headers.get('etag');if(etag&&!opts?.url)lastFirEtag=etag;
 const result=await response.json();if(!response.ok)throw new Error(result.error || 'FIR backend is unavailable.');return result.records as FIRItem[];
}
const detailLoads = new Map<string, Promise<FIRItem | undefined>>();
async function fetchFullFirRecord(id: string): Promise<FIRItem | undefined> {
 const existing = firService.getFirById(id) as SummaryFIRItem | undefined;
 if (existing && !existing._isSummary) return existing;
 const inFlight = detailLoads.get(id);
 if (inFlight) return inFlight;
 const promise = (async () => {
  try {
   const response = await fetch(`/api/fir/records/${encodeURIComponent(id)}`, { cache: 'no-store' });
   if (!response.ok) return existing;
   const body = await response.json();
   const record = body?.record as FIRItem | undefined;
   if (record) {
    firService.mergeServerRecords([record]);
    publish();
    return record;
   }
   return existing;
  } catch {
   return existing;
  } finally {
   detailLoads.delete(id);
  }
 })();
 detailLoads.set(id, promise);
 return promise;
}
function targetFirIdFromArgs(args: unknown[]): string | undefined {
 const first = args[0];
 if (typeof first === 'string' && first.trim()) return first;
 if (first && typeof first === 'object') {
  const obj = first as Record<string, unknown>;
  if (typeof obj.firId === 'string' && obj.firId.trim()) return obj.firId;
  if (typeof obj.id === 'string' && obj.id.trim()) return obj.id;
 }
 return undefined;
}
export const firPersistence={
 getError:()=>failure,
 flush:()=>queue,
 async ensureFirLoaded(id: string){ return fetchFullFirRecord(id); },
 async refresh(){if(activeUser) await this.hydrate(activeUser, true);},
 subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};},
 async hydrate(user:UserSession, preserveRecordsOnError = false){
  await queue.catch(()=>{});
  if(activeUser?.id!==user.id || activeUser?.stationName!==user.stationName || activeUser?.district!==user.district || activeUser?.role!==user.role){ready=false;lastFirEtag='';} // new scope: never revalidate against the previous user's ETag
  activeUser=user;
  const legacy=firService.getLocalMigrationRecords().filter(f=>isFirVisibleToUser(user,f));
  try{
   const fetched=await request();
   const unchanged=fetched===null;
   let records:FIRItem[]=unchanged?firService.getAllFirs():fetched; // ETag matched: server register is identical
   const pending=legacy.filter(f=>!records.some(r=>r.id===f.id));
   if(pending.length && canRegisterFir(user.role)){
    lastFirEtag=''; // POSTs change the register; force a full fetch afterwards
    for(let start=0;start<pending.length;start+=500){const imported=await request('POST',pending.slice(start,start+500).map(record=>({record,expectedVersion:0,preserveNumber:true})),{url:'/api/fir/records'}) as FIRItem[];records=[...records,...imported];}
    firService.replaceServerRecords(records);
   }else if(!unchanged){
    firService.replaceServerRecords(records);
   }
   ready=true;
   publish();
  }catch(error){if(!preserveRecordsOnError || !ready){ready=false;firService.replaceServerRecords([]);}publish(error instanceof Error?error.message:'FIR backend is unavailable.');throw error;}
 },
};

export const persistentFirService=new Proxy(firService,{
 get(target,key){
  const method=Reflect.get(target,key);
  if(!writes.includes(key as Write))return typeof method==='function'?method.bind(target):method;
  return (...args:unknown[])=>{
   const operation=queue.catch(()=>{}).then(async()=>{
    if(!activeUser)throw new Error('FIR session is not ready. Reload and sign in.');
    if(!ready)throw new Error(failure || 'Load FIR records before saving.');
    const targetId = targetFirIdFromArgs(args);
    if (targetId) {
     const current = target.getFirById(targetId) as SummaryFIRItem | undefined;
     if (current?._isSummary) await fetchFullFirRecord(targetId);
    }
    const beforeRaw = target.getRawFirs();
    const beforeMap = new Map(beforeRaw.map(r => [r.id, r]));
    let result:unknown,operationError:unknown;
    try{result=await method.apply(target,args);}catch(error){operationError=error;}
    const afterRaw = target.getRawFirs();
    const changes = afterRaw
      .filter(record => beforeMap.get(record.id) !== record)
      .map(record => ({ record, expectedVersion: beforeMap.get(record.id)?.persistenceVersion || 0 }));
    try{
     if(changes.length){const saved=await request('POST',changes,{url:'/api/fir/records'}) as FIRItem[];target.mergeServerRecords(saved);publish();
      const canonical=(value:unknown)=>value && typeof value==='object' && 'id' in value?saved.find(f=>f.id===(value as FIRItem).id)||value:value;
      result=Array.isArray(result)?result.map(canonical):canonical(result);
     }
    }catch(error){target.restoreRawRecords(beforeRaw);publish(error instanceof Error?error.message:'FIR could not be saved.');throw error;}
    if(operationError)throw operationError;
    return result;
   });
   queue=operation;return operation;
  };
 }
}) as unknown as Persistent;
