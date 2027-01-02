import { NextResponse } from 'next/server';
import { z } from 'zod';
import {issueSession,sessionUser,sessionPrincipal,viewableOfficer,developerAdminUser,validLogin,sameOrigin,demoEnabled,usesDemoSession,SESSION_DURATION_MS,REMEMBERED_ADMIN_DURATION_MS} from '@/lib/serverSession';
import { recordLoginAudit } from '@/lib/loginAudit';
import { isManualSpSession } from '@/lib/accountAuth';
export const runtime='nodejs';
const cookieOptions=(req:Request,expires:number)=>({httpOnly:true,sameSite:'strict' as const,secure:req.url.startsWith('https://'),path:'/',expires:new Date(expires)});
export async function GET(req:Request){
  const principal=await sessionPrincipal(req);
  const user=await sessionUser(req);
  // Local-only instant session: no login click and no repeated login. Never enabled in production.
  const localAutoAdmin=process.env.CMS_LOCAL_AUTO_ADMIN==='true'&&process.env.NODE_ENV!=='production'&&demoEnabled()&&sameOrigin(req);
  const autoIssued=!user&&localAutoAdmin;
  const activeUser=autoIssued?developerAdminUser():user;
  const viewAsActive=Boolean(principal&&principal.userId==='cms_developer_admin'&&principal.viewAs&&activeUser&&activeUser.id!=='cms_developer_admin');
  const response=NextResponse.json({user:activeUser,sessionUser:viewAsActive?developerAdminUser():activeUser,viewAsActive,officerPickerEnabled:demoEnabled(),localAutoAdmin},{status:activeUser?200:401,headers:{'Cache-Control':'no-store'}});
  if(autoIssued&&activeUser){
    const expires=Date.now()+REMEMBERED_ADMIN_DURATION_MS;
    response.cookies.set('cms_session',issueSession(activeUser.id,undefined,false,null,expires),cookieOptions(req,expires));
  }
  return response;
}
export async function POST(req:Request){
  if(!sameOrigin(req))return NextResponse.json({error:'Invalid origin'},{status:403});
  try{const b=z.object({pno:z.string().max(100).optional(),pin:z.string().max(100).optional(),station:z.string().max(200).optional(),switchTo:z.string().max(100).optional(),viewAs:z.string().max(100).nullable().optional(),quickLoginId:z.string().max(100).optional(),rememberDevice:z.boolean().optional()}).parse(await req.json());
  // The developer administrator is never a one-click account: it signs in only
  // with DEV-ADMIN + CMS_DEVELOPER_ADMIN_PASSWORD. Officer quick-login stays open.
  if(b.quickLoginId === 'cms_developer_admin'){
    return NextResponse.json({error:'Developer administrator must sign in with DEV-ADMIN and the configured password.'},{status:403});
  }
  if(b.quickLoginId && demoEnabled()){
    const target = await viewableOfficer(b.quickLoginId);
    if(!target)return NextResponse.json({error:'Account not found.'},{status:404});
    const expires = Date.now() + 10 * 365 * 24 * 60 * 60 * 1000;
    await recordLoginAudit({
      req,
      action: 'QUICK_LOGIN',
      userId: target.id,
      userPno: target.pno,
      userRole: target.role,
      entityId: target.id,
      details: { userName: target.name, rank: target.rank, stationName: target.stationName },
    });
    const response=NextResponse.json({user:target,sessionUser:target,viewAsActive:false});
    response.cookies.set('cms_session',issueSession(target.id,undefined,usesDemoSession(target),null,expires),cookieOptions(req,expires));
    return response;
  }
  if(b.switchTo)return NextResponse.json({error:'Persona switching is disabled. Developer Admin can enter an officer ID with their own session; sign out stays explicit.'},{status:403});
  // View-as: the Developer Admin enters another officer's ID with their own session.
  // No second login happens and the developer stays signed in until they sign out themselves.
  if(b.viewAs!==undefined){
    const principal=await sessionPrincipal(req);
    if(!principal)return NextResponse.json({error:'Login required.'},{status:401});
    if(principal.userId!=='cms_developer_admin')return NextResponse.json({error:'Only the Developer Admin can view another officer ID.'},{status:403});
    const developer=developerAdminUser();
    if(!b.viewAs){
      await recordLoginAudit({
        req,
        action: 'VIEW_AS_END',
        userId: developer.id,
        userPno: developer.pno,
        userRole: developer.role,
        entityId: principal.viewAs || developer.id,
        details: { userName: developer.name, previousViewAsId: principal.viewAs || null },
      });
      const response=NextResponse.json({user:developer,sessionUser:developer,viewAsActive:false});
      response.cookies.set('cms_session',issueSession(developer.id,undefined,false,null,principal.expires),cookieOptions(req,principal.expires));return response;
    }
    const target=await viewableOfficer(b.viewAs);
    if(!target)return NextResponse.json({error:'This officer ID could not be opened for viewing.'},{status:403});
    await recordLoginAudit({
      req,
      action: 'VIEW_AS_START',
      userId: developer.id,
      userPno: developer.pno,
      userRole: developer.role,
      entityId: target.id,
      details: {
        userName: developer.name,
        targetUserId: target.id,
        targetPno: target.pno,
        targetName: target.name,
        targetRole: target.role,
        targetStation: target.stationName,
      },
    });
    const response=NextResponse.json({user:target,sessionUser:developer,viewAsActive:true});
    response.cookies.set('cms_session',issueSession(developer.id,undefined,false,target.id,principal.expires),cookieOptions(req,principal.expires));return response;
  }
  const user = await validLogin(b.pno||'',b.pin||'');
  if(!user){
    await recordLoginAudit({
      req,
      action: 'LOGIN_FAILED',
      userId: null,
      userPno: (b.pno || '').trim() || null,
      userRole: null,
      entityId: (b.pno || '').trim() || 'unknown',
      details: { reason: 'Invalid credentials', attemptedStation: b.station || null },
    });
    return NextResponse.json({error:'Invalid PNO or PIN. Production login must be configured.'},{status:401});
  }
  const livePasswordAdminOnly = process.env.CMS_LEGACY_LOGIN !== 'true' && !demoEnabled();
  if (livePasswordAdminOnly && user.id !== 'cms_developer_admin' && !isManualSpSession(user)) {
    await recordLoginAudit({
      req,
      action: 'LOGIN_FAILED',
      userId: user.id,
      userPno: user.pno,
      userRole: user.role,
      entityId: user.id,
      details: { reason: 'Password login restricted to Developer Admin or configured SP on Live', attemptedStation: b.station || null },
    });
    return NextResponse.json(
      { error: 'Password login is only for Developer Admin or the configured SP account. Please sign in using UPC / Mobile OTP.' },
      { status: 403 },
    );
  }
  if(b.station && b.station !== user.stationName){
    await recordLoginAudit({
      req,
      action: 'LOGIN_FAILED',
      userId: user.id,
      userPno: user.pno,
      userRole: user.role,
      entityId: user.id,
      details: { reason: 'Station mismatch', userName: user.name, attemptedStation: b.station, assignedStation: user.stationName },
    });
    return NextResponse.json({error:'Selected station does not match your assignment.'},{status:403});
  }
  const rememberDevice = b.rememberDevice ?? true;
  const expires = Date.now() + (rememberDevice ? REMEMBERED_ADMIN_DURATION_MS : 8 * 60 * 60 * 1000);
  await recordLoginAudit({
    req,
    action: 'LOGIN_SUCCESS',
    userId: user.id,
    userPno: user.pno,
    userRole: user.role,
    entityId: user.id,
    details: {
      userName: user.name,
      rank: user.rank,
      stationName: user.stationName,
      rememberDevice,
    },
  });
  const response=NextResponse.json({user,sessionUser:user,viewAsActive:false});response.cookies.set('cms_session',issueSession(user.id,undefined,usesDemoSession(user),null,expires),cookieOptions(req,expires));return response;
  }catch{return NextResponse.json({error:'Invalid login request'},{status:400});}
}
export async function DELETE(req:Request){if(!sameOrigin(req))return NextResponse.json({error:'Invalid origin'},{status:403});const active=await sessionUser(req);const principal=await sessionPrincipal(req);if(active||principal){await recordLoginAudit({req,action:'LOGOUT',userId:principal?.userId||active?.id||null,userPno:active?.pno||null,userRole:active?.role||null,entityId:active?.id||principal?.userId||'unknown',details:{userName:active?.name||null,stationName:active?.stationName||null,wasViewAs:Boolean(principal?.viewAs)}});}const r=NextResponse.json({success:true});r.cookies.set('cms_session','',{httpOnly:true,path:'/',maxAge:0});r.cookies.set('cms_dev_origin_session','',{httpOnly:true,path:'/',maxAge:0});return r;}
