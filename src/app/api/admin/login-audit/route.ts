import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sessionPrincipal } from '@/lib/serverSession';
import {
  isStrictDeveloperAdminPrincipal,
  LOGIN_AUDIT_ACTIONS,
  LOGIN_AUDIT_ENTITY,
} from '@/lib/loginAudit';

export const runtime = 'nodejs';

const querySchema = z.object({
  q: z.string().trim().max(200).optional().default(''),
  ip: z.string().trim().max(128).optional().default(''),
  action: z.enum(['ALL', ...LOGIN_AUDIT_ACTIONS]).optional().default('ALL'),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  page: z.coerce.number().int().min(1).max(10000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(50),
});

function parseDetails(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function GET(req: Request) {
  const principal = await sessionPrincipal(req);
  if (!principal) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  if (!isStrictDeveloperAdminPrincipal(principal)) {
    return NextResponse.json(
      { error: 'Access restricted strictly to the Developer Admin ID.' },
      { status: 403 }
    );
  }

  try {
    const url = new URL(req.url);
    const parsed = querySchema.safeParse({
      q: url.searchParams.get('q') ?? undefined,
      ip: url.searchParams.get('ip') ?? undefined,
      action: url.searchParams.get('action') ?? undefined,
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
      page: url.searchParams.get('page') ?? undefined,
      pageSize: url.searchParams.get('pageSize') ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid filter parameters.' }, { status: 400 });
    }

    const { q, ip, action, from, to, page, pageSize } = parsed.data;
    const where: Prisma.AuditLogWhereInput = {
      entityName: LOGIN_AUDIT_ENTITY,
    };

    if (action && action !== 'ALL') {
      where.action = action;
    }

    if (ip) {
      where.ipAddress = { contains: ip, mode: 'insensitive' };
    }

    if (from || to) {
      where.timestamp = {};
      if (from) {
        where.timestamp.gte = new Date(`${from}T00:00:00.000Z`);
      }
      if (to) {
        where.timestamp.lte = new Date(`${to}T23:59:59.999Z`);
      }
    }

    if (q) {
      where.OR = [
        { userPno: { contains: q, mode: 'insensitive' } },
        { userId: { contains: q, mode: 'insensitive' } },
        { entityId: { contains: q, mode: 'insensitive' } },
        { ipAddress: { contains: q, mode: 'insensitive' } },
        { userRole: { contains: q, mode: 'insensitive' } },
        { details: { contains: q, mode: 'insensitive' } },
      ];
    }

    const skip = (page - 1) * pageSize;

    const [total, rows, successCount, failedCount, uniqueIpRows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        skip,
        take: pageSize,
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              pno: true,
              rank: true,
              role: true,
            },
          },
        },
      }),
      prisma.auditLog.count({
        where: { ...where, action: 'LOGIN_SUCCESS' },
      }),
      prisma.auditLog.count({
        where: { ...where, action: 'LOGIN_FAILED' },
      }),
      prisma.auditLog.findMany({
        where,
        select: { ipAddress: true },
        distinct: ['ipAddress'],
        take: 1000,
      }),
    ]);

    const items = rows.map((row) => {
      const details = parseDetails(row.details);
      const userName =
        row.user?.fullName ||
        (typeof details.userName === 'string' ? details.userName : null) ||
        null;
      const rank =
        row.user?.rank || (typeof details.rank === 'string' ? details.rank : null) || null;
      const stationName =
        typeof details.stationName === 'string'
          ? details.stationName
          : typeof details.attemptedStation === 'string'
            ? details.attemptedStation
            : null;
      const accountId =
        row.userId ||
        (typeof details.accountId === 'string' ? details.accountId : null) ||
        row.entityId;

      return {
        id: row.id,
        timestamp: row.timestamp.toISOString(),
        accountId,
        userId: row.userId,
        userPno: row.userPno || row.user?.pno || null,
        userName,
        rank,
        userRole: row.userRole || row.user?.role || null,
        stationName,
        action: row.action,
        ipAddress: row.ipAddress || 'unknown',
        userAgent: row.userAgent || null,
        details,
      };
    });

    return NextResponse.json(
      {
        items,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
        },
        summary: {
          total,
          successCount,
          failedCount,
          uniqueIps: uniqueIpRows.filter((r) => r.ipAddress && r.ipAddress !== 'unknown').length,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('[login-audit] GET failed:', error);
    return NextResponse.json(
      { error: 'Unable to load login IP audit logs from PostgreSQL.' },
      { status: 500 }
    );
  }
}
