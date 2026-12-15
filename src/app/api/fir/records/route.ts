import { apiAccess } from '@/lib/apiSecurity';
import { getAuthoritativeTrackingState, isFirVisibleToUser } from '@/lib/firIntegrity';
import { toSummaryFir } from '@/lib/firSummary';
import { readFirRecordsCached,saveFirRecords,FirRepositoryConflict,FirRepositoryAccessError } from '@/services/firRepository';
import { caseStoreFreshVersion } from '@/lib/runtimeJsonStore';
import type { FIRItem, UserSession } from '@/types';
import { z } from 'zod';
import { after } from 'next/server';
import { refreshCaseAnalysis } from '@/services/caseAnalysisService';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
export const runtime='nodejs';
export const maxDuration=120;
const gzip=promisify(zlib.gzip);

// The FIR register serializes to ~67-75 MB (4,000+ records of Hindi text), so
// list/summary hydration strips narrative blobs (?view=summary) and caches
// pre-gzipped transport per (store version, user scope, view). Clients can also
// pass ?page=1&limit=50 for true server-side pagination.
type FirTransport={ version:number; etag:string; gz:Buffer; records:FIRItem[]; plain?:string };
const transportCache=new Map<string,FirTransport>(); // cache per scope+view
const TRANSPORT_CACHE_LIMIT=12;

function userScope(user:UserSession, view: 'full' | 'summary'):string {
  return JSON.stringify([view,user.id,user.role,user.rank,user.stationName,user.district,user.unitId,user.jurisdictionUnits]);
}

async function buildTransport(user:UserSession, view: 'full' | 'summary'):Promise<FirTransport> {
  const version=await caseStoreFreshVersion('firs');
  const visible=(await readFirRecordsCached()).filter(f=>isFirVisibleToUser(user,f));
  const records=view==='summary'?visible.map(toSummaryFir):visible;
  const etag=`"firs-${view}-${version}-${records.length}"`;
  const gz=(await gzip(Buffer.from(JSON.stringify({records}),'utf8'),{level:4})) as Buffer;
  return {version,etag,gz,records};
}

export async function GET(req:Request){
  const user=await apiAccess(req);if(user instanceof Response)return user;
  try{
    const url = new URL(req.url);
    const pageParam = url.searchParams.get('page');
    if (pageParam !== null) {
      const page = Math.max(1, Number.parseInt(pageParam, 10) || 1);
      const limit = Math.min(500, Math.max(1, Number.parseInt(url.searchParams.get('limit') || '200', 10) || 200));
      const scopeFilter = (url.searchParams.get('scope') || '').toLowerCase();
      const tabFilter = (url.searchParams.get('tab') || '').toUpperCase();
      const search = (url.searchParams.get('search') || '').trim().toLowerCase();
      const station = (url.searchParams.get('station') || '').trim().toLowerCase();
      const status = (url.searchParams.get('status') || '').trim().toUpperCase();

      let list = (await readFirRecordsCached()).filter(f => isFirVisibleToUser(user, f));
      if (station && station !== 'all') {
        list = list.filter(f => (f.policeStation || '').toLowerCase() === station);
      }
      const counts = {
        partA: 0,
        partial: 0,
        underChecking: 0,
        reopen: 0,
        complete: 0,
      };
      for (const f of list) {
        const ts = getAuthoritativeTrackingState(f);
        if (ts === 'PART_A_FRESH') counts.partA++;
        else if (ts === 'PART_B_PARTIAL') counts.partial++;
        else if (ts === 'PART_B_UNDER_CHECKING') counts.underChecking++;
        else if (ts === 'PART_B_REOPEN') counts.reopen++;
        else if (ts === 'COMPLETED') counts.complete++;
      }

      if (scopeFilter === 'part-a') {
        list = list.filter(f => getAuthoritativeTrackingState(f) === 'PART_A_FRESH');
      } else if (scopeFilter === 'part-b') {
        const targetState = tabFilter === 'UNDER_CHECKING'
          ? 'PART_B_UNDER_CHECKING'
          : tabFilter === 'REOPEN'
            ? 'PART_B_REOPEN'
            : 'PART_B_PARTIAL';
        list = list.filter(f => getAuthoritativeTrackingState(f) === targetState);
      } else if (scopeFilter === 'complete') {
        list = list.filter(f => getAuthoritativeTrackingState(f) === 'COMPLETED');
      }

      if (status && status !== 'ALL') {
        list = list.filter(f => (f.status || '').toUpperCase() === status);
      }
      if (search) {
        list = list.filter(f =>
          (f.firNumber || '').toLowerCase().includes(search) ||
          (f.complainantName || '').toLowerCase().includes(search) ||
          (f.actsAndSections || '').toLowerCase().includes(search) ||
          (f.assignedIoName || '').toLowerCase().includes(search) ||
          (f.policeStation || '').toLowerCase().includes(search)
        );
      }

      const total = list.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * limit;
      const records = list.slice(start, start + limit).map(toSummaryFir);
      return Response.json(
        { records, total, page: safePage, limit, totalPages, counts },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const view = url.searchParams.get('view') === 'summary' ? 'summary' : 'full';
    const scope=userScope(user, view);
    const version=await caseStoreFreshVersion('firs');
    let entry=transportCache.get(scope);
    if(!entry||entry.version!==version){
      entry=await buildTransport(user, view);
      transportCache.set(scope,entry);
      while(transportCache.size>TRANSPORT_CACHE_LIMIT){
        const oldest=transportCache.keys().next().value;
        if(oldest===undefined||oldest===scope)break;
        transportCache.delete(oldest);
      }
    }
    if(req.headers.get('if-none-match')===entry.etag){
      return new Response(null,{status:304,headers:{ETag:entry.etag,'Cache-Control':'no-store'}});
    }
    const headers:{[key:string]:string}={'Content-Type':'application/json',ETag:entry.etag,'Cache-Control':'no-store',Vary:'Accept-Encoding'};
    if((req.headers.get('accept-encoding')||'').includes('gzip')){
      return new Response(new Uint8Array(entry.gz),{headers:{...headers,'Content-Encoding':'gzip'}});
    }
    // Rare non-gzip client: serialize once, then reuse the cached string.
    if(!entry.plain)entry.plain=JSON.stringify({records:entry.records});
    return new Response(entry.plain,{headers});
  }
  catch{return Response.json({error:'FIR records could not be loaded.'},{status:503});}
}

export async function POST(req:Request){
  const user=await apiAccess(req);if(user instanceof Response)return user;
  try{
    const records=await saveFirRecords((await req.json()).changes,user);
    after(async()=>{
      // Clear stale full-register transport cache lazily instead of eagerly
      // re-gzipping ~67 MB after every single FIR mutation.
      transportCache.clear();
      for(const fir of records){try{await refreshCaseAnalysis(fir,user);}catch(error){console.error('FIR saved; case comparison refresh failed:',error);}}
    });
    return Response.json({records},{headers:{'Cache-Control':'no-store'}});
  }
  catch(error){return Response.json({error:error instanceof Error?error.message:'FIR save failed.'},{status:error instanceof FirRepositoryAccessError?403:error instanceof FirRepositoryConflict?409:error instanceof z.ZodError||error instanceof SyntaxError?400:503});}
}
