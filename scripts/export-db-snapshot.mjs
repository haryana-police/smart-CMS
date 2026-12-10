// Export a portable, gzipped snapshot of the runtime data that makes a clone
// of this repository behave exactly like the machine it was exported from.
//
//   npm run db:snapshot
//
// Writes prisma/backup/db-snapshot.json.gz. The file is committed so that
// `npm run db:bootstrap` (run automatically by predev/prestart) can restore an
// empty database on any machine. No pg_dump/pg_restore is required: the
// snapshot is plain JSON and is restored through the `pg` driver.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { PrismaClient } from '@prisma/client';
import { loadEnv } from './load-env.mjs';
import { SNAPSHOT_TABLES } from './db-snapshot-tables.mjs';

const rootDir = path.resolve(import.meta.dirname, '..');
const outFile = path.join(rootDir, 'prisma', 'backup', 'db-snapshot.json.gz');
loadEnv(rootDir);

const prisma = new PrismaClient();

function normalize(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

async function main() {
  const snapshot = { version: 2, createdAt: new Date().toISOString(), tables: {} };
  for (const spec of SNAPSHOT_TABLES) {
    // Cast every column to text in PostgreSQL: a JS Date keeps only
    // milliseconds, which silently truncates timestamptz microseconds.
    const columnList = spec.columns.map(c => `"${c.name}"::text AS "${c.name}"`).join(', ');
    const rows = await prisma.$queryRawUnsafe(`SELECT ${columnList} FROM "${spec.name}" ORDER BY 1`);
    snapshot.tables[spec.name] = rows.map(row => spec.columns.map(c => row[c.name] ?? null));
    console.log(`[db:snapshot] ${spec.name}: ${rows.length} rows`);
  }
  await prisma.$disconnect();

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(snapshot), 'utf8'), { level: 9 });
  fs.writeFileSync(outFile, gz);
  console.log(`[db:snapshot] wrote ${path.relative(rootDir, outFile)} (${(gz.length / 1048576).toFixed(2)} MB)`);
}

main().catch(err => {
  console.error('[db:snapshot] FAILED:', err.message);
  process.exit(1);
});
