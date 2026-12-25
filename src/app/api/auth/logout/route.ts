import { NextResponse } from 'next/server';
import { DEV_ORIGIN_COOKIE, PRIMARY_SESSION_COOKIE, sameOrigin, sessionPrincipal, sessionUser } from '@/lib/serverSession';
import { recordLoginAudit } from '@/lib/loginAudit';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const active = await sessionUser(req);
  const principal = await sessionPrincipal(req);
  if (active || principal) {
    await recordLoginAudit({
      req,
      action: 'LOGOUT',
      userId: principal?.userId || active?.id || null,
      userPno: active?.pno || null,
      userRole: active?.role || null,
      entityId: active?.id || principal?.userId || 'unknown',
      details: {
        userName: active?.name || null,
        stationName: active?.stationName || null,
        wasViewAs: Boolean(principal?.viewAs),
      },
    });
  }
  const response = NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
  response.cookies.set(PRIMARY_SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  response.cookies.set(DEV_ORIGIN_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return response;
}
