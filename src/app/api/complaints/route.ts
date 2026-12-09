import {readFirRecordsCached} from '@/services/firRepository';
import {NextResponse} from 'next/server';
import {z} from 'zod';
import {sessionUser,sameOrigin} from '@/lib/serverSession';
import {readComplaintsCached,saveComplaintChanges,ComplaintAccessError,ComplaintConflict} from '@/services/complaintRepository';
import {canViewComplaint} from '@/utils/complaintPermissions';
import {computeDaysPending} from '@/lib/complaintIntegrity';
export const runtime='nodejs';
function failure(e:unknown){const status=e instanceof z.ZodError||e instanceof SyntaxError?400:e instanceof ComplaintAccessError?403:e instanceof ComplaintConflict?409:503;return NextResponse.json({success:false,error:e instanceof z.ZodError?e.issues.map(issue=>issue.message).join(' '):e instanceof Error?e.message:'Complaint save failed'},{status});}
export async function GET(req:Request){const user=await sessionUser(req);if(!user)return NextResponse.json({error:'Login required'},{status:401});try{const firs=await readFirRecordsCached();const firIndex=firs.filter(f=>f.sourceComplaintId).map(f=>({id:f.sourceComplaintId as string,station:f.policeStation,district:f.district}));const complaints=(await readComplaintsCached()).filter(c=>canViewComplaint(user,c).allowed).map(c=>({...c,isFirRegistered:firIndex.some(f=>f.id===c.id && f.station===c.policeStation && f.district===c.district),daysPending:computeDaysPending(c)}));return NextResponse.json({success:true,complaints},{headers:{'Cache-Control':'no-store'}});}catch(e){return failure(e);}}
export async function POST(req:Request){const user=await sessionUser(req);if(!user)return NextResponse.json({error:'Login required'},{status:401});if(!sameOrigin(req))return NextResponse.json({error:'Invalid origin'},{status:403});try{return NextResponse.json({success:true,complaints:await saveComplaintChanges(await req.json(),user)});}catch(e){return failure(e);}}
