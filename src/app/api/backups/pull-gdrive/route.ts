import { NextResponse } from 'next/server';
import { requireDeveloperAdmin, jsonError } from '@/lib/backupAuth';
import { pullLatestFromGDrive } from '@/services/backupService';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const auth = await requireDeveloperAdmin(req);
  if (!auth.ok) return auth.response;

  try {
    const result = await pullLatestFromGDrive();
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
