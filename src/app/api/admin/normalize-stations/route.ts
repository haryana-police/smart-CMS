import { NextResponse } from 'next/server';
import { sessionPrincipal } from '@/lib/serverSession';
import { isStrictDeveloperAdminPrincipal } from '@/lib/loginAudit';
import { normalizeStationRecordsInDb } from '@/lib/stationCanonicalizer';

export const runtime = 'nodejs';

function jsonNoStore(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

async function requireStrictAdmin(req: Request) {
  const principal = await sessionPrincipal(req);
  if (!principal) {
    return { error: jsonNoStore({ error: 'Authentication required.' }, 401) };
  }
  if (!isStrictDeveloperAdminPrincipal(principal)) {
    return {
      error: jsonNoStore(
        { error: 'Station normalization is restricted strictly to the Developer Administrator.' },
        403
      ),
    };
  }
  return { principal };
}

export async function GET(req: Request) {
  const auth = await requireStrictAdmin(req);
  if (auth.error) return auth.error;

  try {
    const preview = await normalizeStationRecordsInDb(true);
    return jsonNoStore(preview);
  } catch (err) {
    return jsonNoStore(
      { error: err instanceof Error ? err.message : 'Failed to inspect station names.' },
      500
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireStrictAdmin(req);
  if (auth.error) return auth.error;

  try {
    const result = await normalizeStationRecordsInDb(false);
    return jsonNoStore({ ok: true, ...result });
  } catch (err) {
    return jsonNoStore(
      { error: err instanceof Error ? err.message : 'Failed to normalize station names.' },
      500
    );
  }
}
