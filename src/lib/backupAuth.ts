import { NextResponse } from 'next/server';
import { apiAccess, forbidden } from '@/lib/apiSecurity';

export async function requireDeveloperAdmin(req: Request) {
  const access = await apiAccess(req);
  if (access instanceof Response) {
    return { ok: false as const, response: access };
  }
  const user = access;
  const isDevAdmin =
    user.id === 'cms_developer_admin' ||
    user.role === 'SUPER_ADMIN' ||
    user.role === 'ADMIN';
  if (!isDevAdmin) {
    return { ok: false as const, response: forbidden('Developer Admin access required.') };
  }
  return { ok: true as const, user };
}

export function jsonError(err: unknown, status = 500) {
  const message = err instanceof Error ? err.message : 'Unexpected server error';
  return NextResponse.json({ error: message }, { status });
}
