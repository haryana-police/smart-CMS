"use client";

import {Suspense,useEffect,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {useAuth} from '@/context/AuthContext';
import {persistentFirService as firService} from '@/services/persistentFirService';
import type {FIRItem} from '@/types';
import {FIRWorkspaceNav} from '@/components/fir-workspace/FIRWorkspaceNav';
import {SearchableFirSelect} from '@/components/fir-workspace/SearchableFirSelect';
import {useMyFilesOptions} from '@/hooks/useMyFilesOptions';
import {myFileToFirStub, myFileToSelectOption} from '@/lib/myFilesFirAdapter';
import {IIFVChargesheetForm} from '@/components/fir/FinalReportModal';
import {buildIifSyncContext} from '@/lib/iifSync';

export type FinalFormType='CHARGESHEET'|'CLOSURE'|'UNTRACED'|'CANCELLED';
const labels:Record<FinalFormType,string>={CHARGESHEET:'Chargesheet / Challan',CLOSURE:'Closure Report',UNTRACED:'Untraced Report',CANCELLED:'Cancellation Report'};
function FIRFinalFormContent(){
 const {currentUser}=useAuth(),search=useSearchParams();
 const [firs,setFirs]=useState<FIRItem[]>([]),[selected,setSelected]=useState(''),[formType,setFormType]=useState<FinalFormType>('CHARGESHEET'),[isPrepared,setIsPrepared]=useState(false),[message,setMessage]=useState('');
 const myFiles=useMyFilesOptions(currentUser);
 useEffect(()=>{const load=()=>setFirs(firService.getAllFirs());load();return firService.subscribe(load);},[currentUser]);
 const linkedId=search.get('firId');
 const matches=linkedId ? firs.filter(f=>f.id===linkedId || f.firNumber===linkedId) : [];
 const linkedFirId=matches.length===1 ? matches[0].id : '';
 useEffect(()=>{const type=search.get('type');setSelected(linkedFirId);if(type && type in labels)setFormType(type as FinalFormType);},[search,linkedFirId]);
 const myFileMatch=myFiles.find(m=>`my-file:${m.id}`===selected);
 const rawActive=firs.find(f=>f.id===selected) || (myFileMatch ? myFileToFirStub(myFileMatch, currentUser) : undefined);
 const sync=buildIifSyncContext(rawActive);
 const active=rawActive ? {
  ...rawActive,
  accusedDetails: (rawActive as any).accusedDetails?.length
    ? (rawActive as any).accusedDetails
    : sync.iif3?.accusedName || sync.iif3?.personName
    ? [{ name: sync.iif3.accusedName || sync.iif3.personName, fatherName: sync.iif3.fatherName || '', address: sync.iif3.address || '' }]
    : (rawActive as any).accusedDetails,
 } : undefined;
 return <div className="space-y-5 px-4 pb-4 pt-0 sm:px-6 sm:pb-6">
  <FIRWorkspaceNav />
  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
   <div className="flex flex-col lg:flex-row lg:items-center gap-3">
    <h1 className="shrink-0 text-base font-bold">Final Report / Chargesheet (I.I.F.-V)</h1>
    <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
     <div className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 text-xs font-semibold">
      <span>FIR</span>
      <SearchableFirSelect
       value={selected}
       onChange={(val)=>{setSelected(val);setIsPrepared(false);setMessage('');}}
       options={firs.map(f=>({value:f.id,label:f.firNumber,sublabel:f.complainantName || undefined,searchText:`${f.firNumber} ${f.complainantName || ''} ${f.actsAndSections || ''}`}))}
       myFileOptions={myFiles.map(myFileToSelectOption)}
       placeholder="Select FIR"
       ariaLabel="Select FIR"
       className="w-full min-w-0"
      />
     </div>
     <label className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-2 text-xs font-semibold">
      <span>Report category</span>
      <select className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900" value={formType} onChange={e=>{setFormType(e.target.value as FinalFormType);setIsPrepared(false);}}>
       {(Object.keys(labels) as FinalFormType[]).map(type=><option key={type} value={type}>{labels[type]}</option>)}
      </select>
     </label>
     <button
      type="button"
      disabled={!active}
      onClick={()=>{if(active){setIsPrepared(true);setMessage('');}}}
      className="shrink-0 rounded-lg bg-[#203c88] hover:bg-[#162d6b] disabled:opacity-50 disabled:cursor-not-allowed px-4 py-2 text-xs font-bold text-white cursor-pointer transition-colors"
     >
      Prepare
     </button>
    </div>
   </div>
   {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
  </div>
  {active && isPrepared ? (
   <IIFVChargesheetForm
    key={`${active.id}-${formType}`}
    fir={active}
    currentUser={currentUser}
    initialFormType={formType}
    inline
    onClose={()=>setIsPrepared(false)}
    onSaved={()=>{setIsPrepared(false);setMessage('Report saved. Forward it to SHO for review before court submission.');}}
   />
  ) : (
   <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-600">
    {active ? "Select the report category and click Prepare to open the form." : "Select the case before preparing a final report."}
   </p>
  )}
 </div>;
}
export default function FIRFinalFormPage(){return <Suspense fallback={<p className="p-6">Loading final report workspace…</p>}><FIRFinalFormContent /></Suspense>;}
