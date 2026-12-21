import { NextResponse } from 'next/server';
import { isDeveloperUsername, readDevOriginSession, sessionUser } from '@/lib/serverSession';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const user = await sessionUser(req);
  if (!user) {
    return NextResponse.json({ user: null, switchFrom: null }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  const devOrigin = readDevOriginSession(req);
  const currentIdent = (user.pno || user.id).toLowerCase();
  const originIdent = devOrigin ? devOrigin.username.toLowerCase() : '';
  const switchFrom =
    devOrigin &&
    (isDeveloperUsername(devOrigin.username) || isDeveloperUsername(devOrigin.userId)) &&
    originIdent !== currentIdent &&
    devOrigin.userId.toLowerCase() !== user.id.toLowerCase()
      ? { username: devOrigin.username, name: devOrigin.name }
      : null;

  return NextResponse.json(
    { user, switchFrom },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
