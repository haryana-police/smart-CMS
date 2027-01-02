import { createHmac, randomBytes, timingSafeEqual, scryptSync } from 'node:crypto';
import { INVESTIGATING_OFFICER_LABEL, normalizeOfficerRole } from '@/lib/officerRoles';
import { isLoginEligibleAccount } from '@/lib/accountAuth';
import type { UserSession } from '@/types';
import type { MasterAccount } from '@/types/adminMaster';

const globals = globalThis as typeof globalThis & { cmsSessionSecret?: string };

/**
 * Attach the FIR ids granted through SIT membership/creation to the session.
 * The SIT module uses this so members can open every FIR clubbed in their SIT
 * while all existing `isFirVisibleToUser` call sites keep working unchanged.
 */
async function withSitAccess(user: UserSession | null): Promise<UserSession | null> {
  if (!user) return null;
  try {
    const { getSitAccessFirIds } = await import('@/lib/sitAccess');
    const sitFirIds = await getSitAccessFirIds(user);
    return sitFirIds.length ? { ...user, sitFirIds } : user;
  } catch {
    return user;
  }
}
// Demo login is ON by default so a freshly deployed test VM works with no runtime setup.
// It now covers only the one-click officer roster (database/seeded accounts) and the
// one-click developer admin. An operational deployment must set DISABLE_DEMO_LOGIN=true;
// then the one-click cards are disabled and real credentials are required.
export const demoEnabled = () => process.env.DISABLE_DEMO_LOGIN !== 'true';

/**
 * Allowed developer usernames from DEVELOPER_USERNAMES (comma-separated, default 'developer'),
 * plus the built-in CMS developer admin identifiers.
 */
export function developerUsernameSet(): Set<string> {
  const raw = process.env.DEVELOPER_USERNAMES ?? 'developer';
  const set = new Set(
    raw
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );
  // Keep built-in developer admin identifiers recognized when present.
  set.add('dev-admin');
  set.add('cms_developer_admin');
  return set;
}

export function isDeveloperUsername(username?: string | null): boolean {
  const normalized = (username || '').trim().toLowerCase();
  if (!normalized) return false;
  return developerUsernameSet().has(normalized);
}

export const PRIMARY_SESSION_COOKIE = 'cms_session';
export const DEV_ORIGIN_COOKIE = 'cms_dev_origin_session';

function secret() {
  const configured = process.env.CMS_SESSION_SECRET;
  if (configured && configured.length >= 32) return configured;
  if (process.env.NODE_ENV === 'production' && !demoEnabled()) throw new Error('CMS_SESSION_SECRET must contain at least 32 characters.');
  return globals.cmsSessionSecret ??= randomBytes(32).toString('hex');
}

const DEVELOPER_ADMIN_IDENTITY: Pick<UserSession, 'rank' | 'avatarUrl'> = {
  rank: 'SUPERINTENDENT_OF_POLICE',
  avatarUrl: '/avatars/sho.png',
};

export function developerAdminUser(): UserSession {
  return { ...DEVELOPER_ADMIN_IDENTITY, id: 'cms_developer_admin', pno: 'DEV-ADMIN', name: 'Developer Admin',
    role: 'SUPER_ADMIN', roleDisplay: 'Developer Administrator', rankDisplay: 'Developer Administrator',
    stationName: 'CMS Administration', stationCode: 'CMS-ADMIN', district: 'All Districts', isDeveloper: true };
}

export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
export const REMEMBERED_ADMIN_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export function issueSession(userId: string, _legacyStation?: string, demo = false, viewAs?: string | null, expires = Date.now() + SESSION_DURATION_MS) {
  const payload: { userId: string; demo: boolean; version: number; expires: number; viewAs?: string } = { userId, demo, version: 3, expires };
  if (viewAs) payload.viewAs = viewAs;
  const value = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return value + '.' + createHmac('sha256', secret()).update(value).digest('hex');
}

async function officerSession(user: { id: string; pno: string; beltNumber?: string | null; fullName: string; rank: string; role: string; status: string; authSource?: string | null; unit: {id: string; name: string; code: string; district: string} }): Promise<UserSession | null> {
  if (!isLoginEligibleAccount({
    id: user.id,
    pno: user.pno,
    fullName: user.fullName,
    role: user.role,
    authSource: user.authSource,
    status: user.status,
    unit: user.unit,
  })) return null;
  const { prisma } = await import('@/lib/prisma');
  // ASP and DSP both work a sub-division supervisor scope, but an ASP commands the
  // whole district (the HRMS sync posts them against a station unit, so the usual
  // parent-chain walk would leave their jurisdiction empty and hide every case).
  const supervisory = user.role === 'DSP_SUBDIV' || user.role === 'ASP' || user.role === 'SP_DISTRICT' || user.role === 'SP';
  const units = supervisory ? await prisma.policeUnit.findMany({
    where: { district: user.unit.district }, select: { id: true, parentId: true, name: true },
  }) : [];
  const scope = new Set([user.unit.id]);
  if (user.role === 'ASP' || user.role === 'SP_DISTRICT' || user.role === 'SP') for (const unit of units) scope.add(unit.id);
  for (let pass = 0; pass < units.length; pass++) {
    for (const unit of units) if (unit.parentId && scope.has(unit.parentId)) scope.add(unit.id);
  }
  const role = normalizeOfficerRole(user.role);
  // The session keeps the DSP sub-division scope for an ASP, but the ID must
  // still read "ASP" in the header, banners and audit trail.
  const roleDisplay = role === 'ENQUIRY_OFFICER'
    ? INVESTIGATING_OFFICER_LABEL
    : user.role === 'ASP' ? 'ASP' : role;
  return {
    id: user.id, pno: user.pno, beltNumber: user.beltNumber || undefined, name: user.fullName,
    rank: user.rank as UserSession['rank'], rankDisplay: user.rank,
    role: role as UserSession['role'], roleDisplay,
    stationName: user.unit.name, stationCode: user.unit.code, district: user.unit.district,
    unitId: user.unit.id, jurisdictionUnits: units.filter(unit => scope.has(unit.id)).map(unit => unit.name),
    isDeveloper: isDeveloperUsername(user.pno) || isDeveloperUsername(user.id),
  };
}

type SessionPrincipal = { userId: string; demo: boolean; expires: number; viewAs?: string };

function readNamedCookie(req: Request, cookieName: string): string | undefined {
  const prefix = `${cookieName}=`;
  return req.headers
    .get('cookie')
    ?.split(';')
    .map((value) => value.trim())
    .find((value) => value.startsWith(prefix))
    ?.slice(prefix.length);
}

function signPayload(payload: Record<string, unknown>): string {
  const value = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return value + '.' + createHmac('sha256', secret()).update(value).digest('hex');
}

function verifySignedPayload<T>(cookie: string | undefined): T | null {
  if (!cookie) return null;
  const [value, signature, extra] = cookie.split('.');
  if (extra || !value || !/^[a-f0-9]{64}$/.test(signature ?? '')) return null;
  const expected = createHmac('sha256', secret()).update(value).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return null;
  return JSON.parse(Buffer.from(value, 'base64url').toString()) as T;
}

export type DevOriginPrincipal = {
  username: string;
  userId: string;
  name: string;
  expires: number;
};

export function issueDevOriginSession(
  dev: Pick<UserSession, 'id' | 'pno' | 'name'>,
  expires = Date.now() + SESSION_DURATION_MS,
): string {
  return signPayload({
    username: dev.pno || dev.id,
    userId: dev.id,
    name: dev.name,
    version: 1,
    expires,
  });
}

export function readDevOriginSession(req: Request): DevOriginPrincipal | null {
  try {
    const cookie = readNamedCookie(req, DEV_ORIGIN_COOKIE);
    const data = verifySignedPayload<{
      username?: unknown;
      userId?: unknown;
      name?: unknown;
      version?: unknown;
      expires?: unknown;
    }>(cookie);
    if (
      !data ||
      data.version !== 1 ||
      typeof data.username !== 'string' ||
      typeof data.userId !== 'string' ||
      !Number.isFinite(data.expires) ||
      Number(data.expires) <= Date.now()
    ) {
      return null;
    }
    if (!isDeveloperUsername(data.username) && !isDeveloperUsername(data.userId)) return null;
    return {
      username: data.username,
      userId: data.userId,
      name: typeof data.name === 'string' && data.name ? data.name : data.username,
      expires: Number(data.expires),
    };
  } catch {
    return null;
  }
}

export function devCookieOptions(req: Request, expires: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: req.url.startsWith('https://'),
    path: '/',
    expires: new Date(expires),
  };
}

export async function resolveUserByIdentifier(identifier: string): Promise<UserSession | null> {
  const trimmed = identifier.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === 'cms_developer_admin' || trimmed.toUpperCase() === 'DEV-ADMIN') {
    return developerAdminUser();
  }
  const { prisma } = await import('@/lib/prisma');
  try {
    const found = await prisma.user.findFirst({
      where: { OR: [{ id: trimmed }, { pno: trimmed.toUpperCase() }] },
      include: { unit: true },
    });
    if (found) return await withSitAccess(await officerSession(found));
  } catch {}
  if (demoEnabled()) {
    try {
      const { getAccountById, getAccountByUsername } = await import('@/services/accountMasterService');
      const byId = await getAccountById(trimmed);
      if (byId && isLoginEligibleAccount(byId)) return masterAccountToSession(byId);
      const byUsername = await getAccountByUsername(trimmed);
      if (byUsername && isLoginEligibleAccount(byUsername)) return masterAccountToSession(byUsername);
    } catch {}
  }
  return null;
}

function readSessionToken(req: Request): SessionPrincipal | null {
  const cookie = readNamedCookie(req, PRIMARY_SESSION_COOKIE);
  const data = verifySignedPayload<{ userId?: unknown; demo?: unknown; version?: unknown; expires?: unknown; viewAs?: unknown }>(cookie);
  if (!data || data.version !== 3 || !Number.isFinite(data.expires) || Number(data.expires) <= Date.now() || typeof data.userId !== 'string') return null;
  return { userId: data.userId, demo: Boolean(data.demo), expires: Number(data.expires), viewAs: typeof data.viewAs === 'string' && data.viewAs ? data.viewAs : undefined };
}

// The raw signed-in principal: still the Developer Admin even while the session
// is viewing another officer's ID. Used by the session route to authorize
// entering, changing or leaving view-as without a second login.
export async function sessionPrincipal(req: Request): Promise<SessionPrincipal | null> {
  try {
    return readSessionToken(req);
  } catch {
    return null;
  }
}

// Officer IDs the Developer Admin may enter with their own session — every role is
// viewable, including the SP office; only the developer identity itself is excluded.
const accountMasterSessions = new WeakSet<UserSession>();

export function usesDemoSession(user: UserSession): boolean {
  return user.id !== 'cms_developer_admin' && (accountMasterSessions.has(user) || !user.unitId);
}

function masterAccountToSession(acc: MasterAccount): UserSession {
  const user: UserSession = {
    id: acc.id,
    pno: acc.pno,
    name: acc.fullName,
    beltNumber: acc.beltNumber,
    rank: acc.rank as UserSession['rank'],
    rankDisplay: acc.rankDisplay || acc.designation,
    role: (acc.role === 'DGP' || acc.role === 'ADGP' || acc.role === 'IG' || acc.role === 'DIG') ? 'SUPER_ADMIN' : acc.role as UserSession['role'],
    roleDisplay: acc.roleDisplay,
    stationName: acc.policeStation,
    stationCode: acc.assignedUnitId || 'HAR-GEN',
    district: acc.district,
    unitId: acc.assignedUnitId,
    jurisdictionUnits: acc.authorizedPoliceStations,
  };
  accountMasterSessions.add(user);
  return user;
}

export async function viewableOfficer(id: string): Promise<UserSession | null> {
  if (!id || id === 'cms_developer_admin') return null;
  // The User table is the source of truth. Legacy JSON accounts remain a fallback only.
  // A demo deployment must still work when the database is unseeded or unreachable.
  const { prisma } = await import('@/lib/prisma');
  let user = null;
  try {
    user = await prisma.user.findUnique({ where: { id }, include: { unit: true } });
  } catch {}
  if (user) return await withSitAccess(await officerSession(user));
  if (demoEnabled()) {
    try {
      const { getAccountById } = await import('@/services/accountMasterService');
      const acc = await getAccountById(id);
      if (acc && isLoginEligibleAccount(acc)) return await withSitAccess(masterAccountToSession(acc));
    } catch {}
  }
  return null;
}

async function baseSessionUser(userId: string, demo: boolean): Promise<UserSession | null> {
  if (userId === 'cms_developer_admin') {
    const developerPasswordConfigured = Boolean(
      process.env.CMS_DEVELOPER_ADMIN_PASSWORD ||
      process.env.CMS_DEVELOPER_ADMIN_PASSWORD_HASH,
    );
    return (demoEnabled() || developerPasswordConfigured) ? developerAdminUser() : null;
  }
  const { prisma } = await import('@/lib/prisma');
  let user = null;
  try {
    user = await prisma.user.findUnique({ where: { id: userId }, include: { unit: true } });
  } catch {}
  if (user) return await withSitAccess(await officerSession(user));
  if (demo && demoEnabled()) {
    try {
      const { getAccountById } = await import('@/services/accountMasterService');
      const acc = await getAccountById(userId);
      if (acc && isLoginEligibleAccount(acc)) return await withSitAccess(masterAccountToSession(acc));
    } catch {}
  }
  return null;
}

export async function sessionUser(req: Request): Promise<UserSession | null> {
  try {
    const token = readSessionToken(req);
    if (!token) return null;
    const base = await baseSessionUser(token.userId, token.demo);
    if (!base) return null;
    // View-as: the developer keeps their own signed-in session while every screen and
    // record filter resolves to the viewed officer. An unknown, removed or temporarily
    // unresolvable target falls back to the developer's own view instead of ending the session.
    if (base.id === 'cms_developer_admin' && token.viewAs) {
      try {
        const viewed = await viewableOfficer(token.viewAs);
        if (viewed) return viewed;
      } catch {
        return base;
      }
    }
    return base;
  } catch {
    return null;
  }
}

export async function validLogin(pno: string, pin: string): Promise<UserSession | null> {
  if (pno.trim().toUpperCase() === 'DEV-ADMIN') {
    // The developer administrator signs in with the configured password. A deployment
    // may instead keep only a scrypt hash (salt:hex, the same format as
    // User.passwordHash) in the environment, so the plaintext password never has to be
    // stored in git or read back from the process. A malformed hash fails closed.
    const hash = process.env.CMS_DEVELOPER_ADMIN_PASSWORD_HASH;
    if (hash) {
      const [salt, expected, extra] = hash.trim().split(':');
      if (extra || !/^[a-f0-9]{32}$/i.test(salt ?? '') || !/^[a-f0-9]{128}$/i.test(expected ?? '')) return null;
      const supplied = scryptSync(pin, salt, 64);
      return timingSafeEqual(supplied, Buffer.from(expected, 'hex')) ? developerAdminUser() : null;
    }
    const password = process.env.CMS_DEVELOPER_ADMIN_PASSWORD;
    if (!password) return null;
    const supplied = createHmac('sha256', secret()).update(pin).digest();
    const expected = createHmac('sha256', secret()).update(password).digest();
    return timingSafeEqual(supplied, expected) ? developerAdminUser() : null;
  }
  // User table is checked first so credentials come from the database, not the legacy JSON store.
  const { prisma } = await import('@/lib/prisma');
  let user = null;
  try {
    user = await prisma.user.findUnique({ where: { pno: pno.trim().toUpperCase() }, include: { unit: true } });
  } catch {}
  if (user) {
    const [salt, hash, extra] = user.passwordHash.split(':');
    if (extra || !salt || !/^[a-f0-9]{128}$/.test(hash ?? '')) return null;
    return timingSafeEqual(scryptSync(pin, salt, 64), Buffer.from(hash, 'hex')) ? withSitAccess(await officerSession(user)) : null;
  }
  if (demoEnabled()) {
    try {
      const { getAccountByUsername } = await import('@/services/accountMasterService');
      const acc = await getAccountByUsername(pno);
      if (acc && isLoginEligibleAccount(acc)) {
        if (acc.passwordHash) {
          const [salt, hash, extra] = acc.passwordHash.split(':');
          if (!extra && salt && /^[a-f0-9]{128}$/.test(hash ?? '')) {
            const match = timingSafeEqual(scryptSync(pin, salt, 64), Buffer.from(hash, 'hex'));
            if (match) return await withSitAccess(masterAccountToSession(acc));
          }
        }
      }
    } catch {}
  }
  return null;
}

export function sameOrigin(req:Request){
 const origin=req.headers.get('origin');
 if(!origin)return true;
 try{
  const originHost=new URL(origin).host;
  const hosts=[req.headers.get('x-forwarded-host'),req.headers.get('host')]
   .filter((value):value is string=>Boolean(value))
   .flatMap(value=>value.split(','))
   .map(value=>value.trim())
   .filter(Boolean);
  if(hosts.includes(originHost))return true;
  if(origin===new URL(req.url).origin)return true;
  // Allow test VM IP or local network host connections
  const allowed=(process.env.CMS_ALLOWED_ORIGINS || '').split(',').map(value=>value.trim()).filter(Boolean);
  if(allowed.includes(origin)) return true;
 }catch{}
 return false;
}
