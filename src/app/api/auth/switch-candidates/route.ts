import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isDeveloperUsername, sessionUser, demoEnabled } from '@/lib/serverSession';
import { isLoginEligibleAccount } from '@/lib/accountAuth';
import { INVESTIGATING_OFFICER_LABEL, normalizeOfficerRole } from '@/lib/officerRoles';

export const runtime = 'nodejs';

function formatCandidateRole(rawRole: string): string {
  const normalized = normalizeOfficerRole(rawRole);
  if (normalized === 'ENQUIRY_OFFICER') return 'EO/IO';
  if (String(rawRole || '').toUpperCase() === 'ASP') return 'ASP';
  return normalized || rawRole;
}

function getCandidateSortPriority(role: string): number {
  const r = String(role || '').toUpperCase();
  if (r === 'SHO') return 0;
  if (r === 'SP' || r === 'SP_DISTRICT' || r === 'ASP' || r === 'DSP_SUBDIV') return 1;
  if (r === 'MHC' || r === 'MM') return 2;
  if (r === 'ENQUIRY_OFFICER' || r === 'IO/EO' || r === 'EO/IO') return 3;
  return 4;
}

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
  const rawLimit = Number(url.searchParams.get('limit') || 5000);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 5000) : 5000;

  const rows: CandidateRow[] = [];
  const seen = new Set<string>();

  try {
    const dbUsers = await prisma.user.findMany({
      where: { status: 'ACTIVE' },
      include: { unit: true },
      orderBy: [{ fullName: 'asc' }, { pno: 'asc' }],
    });
    for (const u of dbUsers) {
      if (!isLoginEligibleAccount({
        id: u.id,
        pno: u.pno,
        fullName: u.fullName,
        role: u.role,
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
      const roleDisplay = formatCandidateRole(u.role);
      rows.push({
        id: u.id,
        username: uname,
        name: u.fullName,
        meta: [roleDisplay, unitName, district].filter(Boolean).join(' · '),
        role: roleDisplay,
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
        const roleDisplay = formatCandidateRole(acc.role);
        rows.push({
          id: acc.id,
          username: uname,
          name: acc.fullName,
          meta: [roleDisplay, acc.policeStation, acc.district].filter(Boolean).join(' · '),
          role: roleDisplay,
          unit: acc.policeStation,
          district: acc.district,
          kind: 'DEMO',
        });
      }
    } catch {}
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const roleAlias = (role: string) => {
    const r = role.toUpperCase();
    if (r === 'ENQUIRY_OFFICER') return 'io eo enquiry investigating officer';
    if (r === 'DSP_SUBDIV') return 'dsp asp so sub divisional officer';
    if (r === 'STATION_STAFF') return 'staff constable hc asi si';
    if (r === 'MHC' || r === 'MM') return 'mhc mm munshi';
    return r.replaceAll('_', ' ');
  };

  const scored = rows
    .map((row) => {
      if (tokens.length === 0) return { row, score: 1 };
      const u = row.username.toLowerCase();
      const n = row.name.toLowerCase();
      const haystack = `${u} ${n} ${row.role} ${roleAlias(row.role)} ${row.unit} ${row.district} ${row.meta}`.toLowerCase();
      if (!tokens.every((token) => haystack.includes(token))) return null;
      if (u === q || n === q) return { row, score: 0 };
      if (u.startsWith(q) || n.startsWith(q)) return { row, score: 1 };
      if (tokens.every((token) => n.includes(token) || u.includes(token))) return { row, score: 2 };
      return { row, score: 3 };
    })
    .filter((entry): entry is { row: CandidateRow; score: number } => entry !== null);

  if (tokens.length > 0) {
    scored.sort(
      (a, b) =>
        a.score - b.score ||
        getCandidateSortPriority(a.row.role) - getCandidateSortPriority(b.row.role) ||
        a.row.name.localeCompare(b.row.name)
    );
  } else {
    scored.sort(
      (a, b) =>
        getCandidateSortPriority(a.row.role) - getCandidateSortPriority(b.row.role) ||
        a.row.name.localeCompare(b.row.name)
    );
  }

  const total = scored.length;
  const candidates = scored.slice(0, limit).map((entry) => entry.row);
  return NextResponse.json({ candidates, total }, { headers: { 'Cache-Control': 'no-store' } });
}
