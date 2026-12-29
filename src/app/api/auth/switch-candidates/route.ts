import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isDeveloperUsername, sessionUser, demoEnabled } from '@/lib/serverSession';
import { isLoginEligibleAccount } from '@/lib/accountAuth';

export const runtime = 'nodejs';

type CandidateRow = {
  id: string;
  username: string;
  name: string;
  meta: string;
  role: string;
  unit: string;
  district: string;
  kind: 'OFFICER' | 'DEMO';
};

export async function GET(req: Request) {
  const actor = await sessionUser(req);
  if (!actor) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!isDeveloperUsername(actor.pno) && !isDeveloperUsername(actor.id)) {
    return NextResponse.json({ error: 'developer_only' }, { status: 403 });
  }

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const rawLimit = Number(url.searchParams.get('limit') || 200);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 500) : 200;

  const rows: CandidateRow[] = [];
  const seen = new Set<string>();

  try {
    const dbUsers = await prisma.user.findMany({
      where: { status: 'ACTIVE' },
      include: { unit: true },
      orderBy: [{ fullName: 'asc' }, { pno: 'asc' }],
      take: 1000,
    });
    for (const u of dbUsers) {
      if (!isLoginEligibleAccount({
        id: u.id,
        pno: u.pno,
        fullName: u.fullName,
        authSource: u.authSource,
        status: u.status,
        unit: u.unit,
      })) continue;
      const uname = (u.pno || '').trim();
      const lower = uname.toLowerCase();
      if (!uname || isDeveloperUsername(uname) || isDeveloperUsername(u.id) || lower.endsWith('.demo')) continue;
      if (seen.has(lower)) continue;
      seen.add(lower);
      const unitName = u.unit?.name || '';
      const district = u.unit?.district || '';
      rows.push({
        id: u.id,
        username: uname,
        name: u.fullName,
        meta: [u.role, unitName, district].filter(Boolean).join(' · '),
        role: u.role,
        unit: unitName,
        district,
        kind: 'OFFICER',
      });
    }
  } catch {
    // Fall back to demo accounts if DB is unavailable.
  }

  if (rows.length === 0 && demoEnabled()) {
    try {
      const { getAllAccounts } = await import('@/services/accountMasterService');
      const accounts = await getAllAccounts();
      for (const acc of accounts) {
        if (!isLoginEligibleAccount(acc)) continue;
        const uname = (acc.pno || acc.id || '').trim();
        const lower = uname.toLowerCase();
        if (!uname || isDeveloperUsername(uname) || isDeveloperUsername(acc.id) || lower.endsWith('.demo')) continue;
        if (seen.has(lower)) continue;
        seen.add(lower);
        rows.push({
          id: acc.id,
          username: uname,
          name: acc.fullName,
          meta: [acc.roleDisplay || acc.role, acc.policeStation, acc.district].filter(Boolean).join(' · '),
          role: acc.role,
          unit: acc.policeStation,
          district: acc.district,
          kind: 'DEMO',
        });
      }
    } catch {}
  }

  const scored = rows
    .map((row) => {
      if (!q) return { row, score: 1 };
      const u = row.username.toLowerCase();
      const n = row.name.toLowerCase();
      const m = `${row.role} ${row.unit} ${row.district}`.toLowerCase();
      if (u === q || n === q) return { row, score: 0 };
      if (u.startsWith(q) || n.startsWith(q)) return { row, score: 1 };
      if (u.includes(q) || n.includes(q) || m.includes(q)) return { row, score: 2 };
      return null;
    })
    .filter((entry): entry is { row: CandidateRow; score: number } => entry !== null);

  if (q) {
    scored.sort((a, b) => a.score - b.score || a.row.name.localeCompare(b.row.name));
  }

  const candidates = scored.slice(0, limit).map((entry) => entry.row);
  return NextResponse.json({ candidates }, { headers: { 'Cache-Control': 'no-store' } });
}
