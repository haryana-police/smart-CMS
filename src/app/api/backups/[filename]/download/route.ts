import fs from 'fs';
import { NextResponse } from 'next/server';
import { requireDeveloperAdmin, jsonError } from '@/lib/backupAuth';
import { resolveSafeBackupPath } from '@/services/backupService';

export const runtime = 'nodejs';

export async function GET(
  req: Request,
  context: { params: Promise<{ filename: string }> }
) {
  const auth = await requireDeveloperAdmin(req);
  if (!auth.ok) return auth.response;

  try {
    const { filename } = await context.params;
    const filePath = resolveSafeBackupPath(decodeURIComponent(filename));
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: 'Backup file not found.' }, { status: 404 });
    }
    const buffer = fs.readFileSync(filePath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(buffer.length),
      },
    });
  } catch (err) {
    return jsonError(err, 400);
  }
}
