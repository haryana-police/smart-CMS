import { NextResponse } from 'next/server';
import { requireDeveloperAdmin, jsonError } from '@/lib/backupAuth';
import { restoreBackup } from '@/services/backupService';

export const runtime = 'nodejs';

export async function POST(
  req: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const auth = await requireDeveloperAdmin(req);
  if (!auth.ok) return auth.response;

  try {
    const { filename } = await context.params;
    await restoreBackup(decodeURIComponent(filename));
    return NextResponse.json({ ok: true, message: `Database restored from ${filename}` });
  } catch (err) {
    return jsonError(err, 400);
  }
}
