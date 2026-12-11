import fs from 'fs';
import { NextResponse } from 'next/server';
import { requireDeveloperAdmin, jsonError } from '@/lib/backupAuth';
import { getLatestBackup, resolveSafeBackupPath } from '@/services/backupService';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const auth = await requireDeveloperAdmin(req);
  if (!auth.ok) return auth.response;

  try {
    const latest = getLatestBackup();
    if (!latest) {
      return NextResponse.json({ error: 'No backup files available.' }, { status: 404 });
    }
    const filePath = resolveSafeBackupPath(latest.name);
    const buffer = fs.readFileSync(filePath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/gzip',
        'Content-Disposition': `attachment; filename="${latest.name}"`,
        'Content-Length': String(buffer.length),
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
