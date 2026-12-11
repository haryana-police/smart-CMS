import { NextResponse } from 'next/server';
import { requireDeveloperAdmin, jsonError } from '@/lib/backupAuth';
import { deleteBackup } from '@/services/backupService';

export const runtime = 'nodejs';

export async function DELETE(
  req: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const auth = await requireDeveloperAdmin(req);
  if (!auth.ok) return auth.response;

  try {
    const { filename } = await context.params;
    deleteBackup(decodeURIComponent(filename));
    return NextResponse.json({ ok: true, message: `Deleted ${filename}` });
  } catch (err) {
    return jsonError(err, 400);
  }
}
