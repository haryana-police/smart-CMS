import { NextResponse } from 'next/server';
import { requireDeveloperAdmin, jsonError } from '@/lib/backupAuth';
import { listBackups, getSchedule } from '@/services/backupService';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const auth = await requireDeveloperAdmin(req);
  if (!auth.ok) return auth.response;

  try {
    const backups = listBackups();
    const schedule = getSchedule();
    return NextResponse.json({ backups, schedule, serverTime: new Date().toISOString() });
  } catch (err) {
    return jsonError(err);
  }
}
