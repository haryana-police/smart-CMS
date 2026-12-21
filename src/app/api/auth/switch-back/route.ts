import { NextResponse } from 'next/server';
import {
  DEV_ORIGIN_COOKIE,
  PRIMARY_SESSION_COOKIE,
  SESSION_DURATION_MS,
  devCookieOptions,
  isDeveloperUsername,
  issueSession,
  readDevOriginSession,
  resolveUserByIdentifier,
  sameOrigin,
  usesDemoSession,
} from '@/lib/serverSession';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });

  const origin = readDevOriginSession(req);
  if (!origin || (!isDeveloperUsername(origin.username) && !isDeveloperUsername(origin.userId))) {
    return NextResponse.json({ error: 'no_developer_origin' }, { status: 403 });
  }

  const devUser =
    (await resolveUserByIdentifier(origin.userId)) ||
    (await resolveUserByIdentifier(origin.username));

  if (!devUser) {
    return NextResponse.json({ error: 'developer_not_found' }, { status: 404 });
  }

  const expires = Math.max(origin.expires, Date.now() + SESSION_DURATION_MS);
  const response = NextResponse.json(
    { user: { ...devUser, isDeveloper: true } },
    { headers: { 'Cache-Control': 'no-store' } },
  );

  response.cookies.set(
    PRIMARY_SESSION_COOKIE,
    issueSession(devUser.id, undefined, usesDemoSession(devUser), null, expires),
    devCookieOptions(req, expires),
  );
  response.cookies.set(DEV_ORIGIN_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });

  return response;
}
