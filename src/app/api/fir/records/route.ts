import { apiAccess } from '@/lib/apiSecurity';
import { isFirVisibleToUser } from '@/lib/firIntegrity';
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

// The FIR register serializes to ~67 MB (4,000+ records of Hindi text), so the
// transport is cached per (store version, user scope) and served pre-gzipped.
// Clients revalidate with If-None-Match: an unchanged register answers 304 with
// zero body instead of another full download.
type FirTransport={ version:number; etag:string; gz:Buffer; records:FIRItem[]; plain?:string };
const transportCache=new Map<string,FirTransport>(); // cache per scope (v7)
const TRANSPORT_CACHE_LIMIT=8;

function userScope(user:UserSession):string {
  return JSON.stringify([user.id,user.role,user.rank,user.stationName,user.district,user.unitId,user.jurisdictionUnits]);
}

async function buildTransport(user:UserSession):Promise<FirTransport> {
  const version=await caseStoreFreshVersion('firs');
  const records=(await readFirRecordsCached()).filter(f=>isFirVisibleToUser(user,f));
  const etag=`"firs-${version}-${records.length}"`;
  const gz=(await gzip(Buffer.from(JSON.stringify({records}),'utf8'),{level:4})) as Buffer;
  return {version,etag,gz,records};
}

export async function GET(req:Request){
  const user=await apiAccess(req);if(user instanceof Response)return user;
  try{
    const scope=userScope(user);
    const version=await caseStoreFreshVersion('firs');
    let entry=transportCache.get(scope);
    if(!entry||entry.version!==version){
      entry=await buildTransport(user);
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
      // The write bumped the store version; rebuild this user's transport in the
      // background so their next GET is instant instead of re-gzipping 67 MB.
      transportCache.delete(userScope(user));
      try{await buildTransport(user).then(entry=>{transportCache.set(userScope(user),entry);});}catch{/* lazy rebuild on next GET */}
      for(const fir of records){try{await refreshCaseAnalysis(fir,user);}catch(error){console.error('FIR saved; case comparison refresh failed:',error);}}
    });
    return Response.json({records},{headers:{'Cache-Control':'no-store'}});
  }
  catch(error){return Response.json({error:error instanceof Error?error.message:'FIR save failed.'},{status:error instanceof FirRepositoryAccessError?403:error instanceof FirRepositoryConflict?409:error instanceof z.ZodError||error instanceof SyntaxError?400:503});}
}
