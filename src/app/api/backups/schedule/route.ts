import { NextResponse } from 'next/server';
import { requireDeveloperAdmin, jsonError } from '@/lib/backupAuth';
import { setSchedule } from '@/services/backupService';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const auth = await requireDeveloperAdmin(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const enabled = Boolean(body?.enabled);
    const time = typeof body?.time === 'string' ? body.time : '01:00';
    const schedule = setSchedule(enabled, time);
    return NextResponse.json({ schedule });
  } catch (err) {
    return jsonError(err, 400);
  }
}
