import { prisma } from '@/lib/prisma';
import { DEVELOPER_ADMIN_ID } from '@/lib/developerAdmin';

export const LOGIN_AUDIT_ENTITY = 'AuthSession';

export const LOGIN_AUDIT_ACTIONS = [
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'QUICK_LOGIN',
  'VIEW_AS_START',
  'VIEW_AS_END',
  'LOGOUT',
] as const;

export type LoginAuditAction = (typeof LOGIN_AUDIT_ACTIONS)[number];

/**
 * Strict Developer Admin check (ID-only, NOT role-based, NOT allowed while in View-As).
 */
export function isStrictDeveloperAdminPrincipal(
  principal?: { userId?: string | null; viewAs?: string | null } | null
): boolean {
  return Boolean(principal && principal.userId === DEVELOPER_ADMIN_ID && !principal.viewAs);
}

/**
 * Normalize an IP string extracted from reverse proxy / HTTP headers.
 */
function normalizeIp(raw: string): string {
  const trimmed = raw.trim().replace(/^"+|"+$/g, '');
  if (!trimmed) return '';
  // Strip IPv6-mapped IPv4 prefix (::ffff:1.2.3.4 -> 1.2.3.4)
  const unmapped = trimmed.replace(/^::ffff:/i, '');
  // Handle [ipv6]:port
  if (unmapped.startsWith('[')) {
    const close = unmapped.indexOf(']');
    if (close > 1) return unmapped.slice(1, close);
  }
  // Handle ipv4:port (only when there is a single colon)
  const colonCount = (unmapped.match(/:/g) || []).length;
  if (colonCount === 1 && /^\d+\.\d+\.\d+\.\d+:\d+$/.test(unmapped)) {
    return unmapped.split(':')[0];
  }
  return unmapped.slice(0, 128);
}

/**
 * Extracts client IP address from request headers.
 * Behind Nginx / Apache / Load Balancer / Cloudflare, ensure X-Forwarded-For / X-Real-IP
 * are forwarded to Next.js.
 */
export function extractClientIp(req: Request): string {
  const headers = req.headers;

  const forwardedFor = headers.get('x-forwarded-for');
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0];
    const ip = normalizeIp(first || '');
    if (ip) return ip;
  }

  const realIp = headers.get('x-real-ip');
  if (realIp) {
    const ip = normalizeIp(realIp);
    if (ip) return ip;
  }

  const cfIp = headers.get('cf-connecting-ip');
  if (cfIp) {
    const ip = normalizeIp(cfIp);
    if (ip) return ip;
  }

  const clientIp = headers.get('x-client-ip');
  if (clientIp) {
    const ip = normalizeIp(clientIp);
    if (ip) return ip;
  }

  return 'unknown';
}

export function extractUserAgent(req: Request): string | null {
  const ua = req.headers.get('user-agent');
  if (!ua) return null;
  return ua.trim().slice(0, 500) || null;
}

export interface LoginAuditInput {
  req: Request;
  action: LoginAuditAction;
  userId?: string | null;
  userPno?: string | null;
  userRole?: string | null;
  entityId?: string | null;
  details?: Record<string, unknown>;
}

/**
 * Writes an immutable authentication audit entry into PostgreSQL AuditLog.
 * Never throws so authentication flows are never blocked by audit logging issues.
 */
export async function recordLoginAudit(input: LoginAuditInput): Promise<void> {
  const ipAddress = extractClientIp(input.req);
  const userAgent = extractUserAgent(input.req);
  const entityId = (input.entityId || input.userId || input.userPno || 'unknown').slice(0, 200);
  const safeUserId = input.userId ? input.userId.slice(0, 128) : null;

  const payload = {
    ...(input.details || {}),
    accountId: input.userId || null,
    ipSource: input.req.headers.get('x-forwarded-for')
      ? 'x-forwarded-for'
      : input.req.headers.get('x-real-ip')
        ? 'x-real-ip'
        : input.req.headers.get('cf-connecting-ip')
          ? 'cf-connecting-ip'
          : input.req.headers.get('x-client-ip')
            ? 'x-client-ip'
            : 'none',
  };

  const baseData = {
    userPno: input.userPno ? input.userPno.slice(0, 100) : null,
    userRole: input.userRole ? input.userRole.slice(0, 100) : null,
    action: input.action,
    entityName: LOGIN_AUDIT_ENTITY,
    entityId,
    ipAddress,
    userAgent,
    details: JSON.stringify(payload),
  };

  try {
    await prisma.auditLog.create({
      data: {
        ...baseData,
        userId: safeUserId,
      },
    });
  } catch (err: unknown) {
    // If userId is a synthetic account (e.g. cms_developer_admin) missing from User table,
    // retry with userId = null while preserving accountId in entityId and details.
    const code = (err as { code?: string } | null)?.code;
    if (safeUserId && code === 'P2003') {
      try {
        await prisma.auditLog.create({
          data: {
            ...baseData,
            userId: null,
          },
        });
      } catch (retryErr) {
        console.error('[loginAudit] Failed to record login audit (retry):', retryErr);
      }
      return;
    }
    console.error('[loginAudit] Failed to record login audit:', err);
  }
}
