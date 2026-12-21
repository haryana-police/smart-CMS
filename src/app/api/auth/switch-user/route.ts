import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  DEV_ORIGIN_COOKIE,
  PRIMARY_SESSION_COOKIE,
  SESSION_DURATION_MS,
  devCookieOptions,
  isDeveloperUsername,
  issueDevOriginSession,
  issueSession,
  resolveUserByIdentifier,
  sameOrigin,
  sessionPrincipal,
  sessionUser,
  usesDemoSession,
} from '@/lib/serverSession';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });

  const principal = await sessionPrincipal(req);
  if (!principal) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const actor = principal.userId === 'cms_developer_admin' ? await resolveUserByIdentifier('cms_developer_admin') : await sessionUser(req);
  if (!actor) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  if (!isDeveloperUsername(actor.pno) && !isDeveloperUsername(actor.id)) {
    return NextResponse.json({ error: 'developer_only' }, { status: 403 });
  }

  let body: { username?: string };
  try {
    body = z.object({ username: z.string().max(120).optional() }).parse(await req.json());
  } catch {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 });
  }

  const targetUsername = (body.username || '').trim();
  if (!targetUsername) {
    return NextResponse.json({ error: 'username_required' }, { status: 400 });
  }
  if (isDeveloperUsername(targetUsername)) {
    return NextResponse.json({ error: 'cannot_switch_to_developer' }, { status: 400 });
  }

  const target = await resolveUserByIdentifier(targetUsername);
  if (!target) {
    return NextResponse.json({ error: 'user_not_found' }, { status: 404 });
  }

  const expires = Math.max(principal.expires, Date.now() + SESSION_DURATION_MS);
  const switchFrom = { username: actor.pno || actor.id, name: actor.name };

  const response = NextResponse.json(
    { user: target, switchFrom },
    { headers: { 'Cache-Control': 'no-store' } },
  );

  // Developer origin cookie holds ONLY the signed developer identity.
  response.cookies.set(DEV_ORIGIN_COOKIE, issueDevOriginSession(actor, expires), devCookieOptions(req, expires));
  // Primary session cookie switches to the target user.
  response.cookies.set(
    PRIMARY_SESSION_COOKIE,
    issueSession(target.id, undefined, usesDemoSession(target), null, expires),
    devCookieOptions(req, expires),
  );

  return response;
}
