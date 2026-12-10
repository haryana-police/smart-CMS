// Diagnose why FIR data is missing on a machine: env, connectivity, schema and
// row counts in one readable report.
//
//   npm run db:doctor
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import pg from 'pg';
import { loadEnv } from './load-env.mjs';

const rootDir = path.resolve(import.meta.dirname, '..');
const ok = m => console.log(`  [OK]   ${m}`);
const bad = m => console.log(`  [FAIL] ${m}`);
const warn = m => console.log(`  [WARN] ${m}`);
let problems = 0;

console.log('\n=== CMS data doctor ===\n');

// 1. env
loadEnv(rootDir);
const url = process.env.POSTGRES_DATABASE_URL || '';
if (!url) {
  bad('POSTGRES_DATABASE_URL is not set (check .env.local next to package.json)');
  problems++;
} else {
  const masked = url.replace(/:\/\/([^:]+):([^@]+)@/, '://$1:***@');
  ok(`POSTGRES_DATABASE_URL = ${masked}`);
}

// 2. snapshot files
for (const rel of ['prisma/backup/db-snapshot.json.gz', 'prisma/backup/schema.sql', 'prisma/backup/cms-storage.tgz']) {
  const full = path.join(rootDir, rel);
  if (fs.existsSync(full)) ok(`${rel} present (${(fs.statSync(full).size / 1048576).toFixed(2)} MB)`);
  else { bad(`${rel} missing — run: git pull`); problems++; }
}

// 3. connectivity + schema + data
if (url) {
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
    const meta = await client.query('SELECT current_database() AS db, version() AS v');
    ok(`connected to "${meta.rows[0].db}" — ${meta.rows[0].v.split(',')[0]}`);

    const tables = await client.query(`
      SELECT COUNT(*)::int AS n FROM information_schema.tables
      WHERE table_schema='public' AND table_name IN ('FirRecord','User','ImportedJsonDocument')`);
    if (tables.rows[0].n === 0) {
      bad('schema is missing — run: npm run db:bootstrap');
      problems++;
    } else if (tables.rows[0].n < 3) {
      warn(`schema is partial (${tables.rows[0].n}/3 core tables) — run: npm run db:bootstrap`);
      problems++;
    } else {
      ok('schema present (FirRecord, User, ImportedJsonDocument)');
      const gen = await client.query(`
        SELECT COUNT(*)::int AS n FROM information_schema.columns
        WHERE table_schema='public' AND is_generated='ALWAYS'`);
      if (gen.rows[0].n === 12) ok('12 generated columns present (filters/counts will work)');
      else { warn(`${gen.rows[0].n} generated columns (expected 12) — schema was created by prisma db push instead of schema.sql`); }

      const counts = await client.query(`
        SELECT
          (SELECT COUNT(*) FROM "FirRecord")::int AS firs,
          (SELECT COUNT(*) FROM "User")::int AS users,
          (SELECT COUNT(*) FROM "ImportedJsonDocument")::int AS docs`);
      const { firs, users, docs } = counts.rows[0];
      if (firs > 0) ok(`FirRecord = ${firs}`);
      else { bad('FirRecord = 0 — data was never loaded: run: npm run db:bootstrap'); problems++; }
      if (users > 0) ok(`User = ${users}`); else { warn('User = 0 — no logins will work'); problems++; }
      if (docs > 0) ok(`ImportedJsonDocument = ${docs}`); else warn('ImportedJsonDocument = 0 — registers/complaints will be empty');

      // expected total from the committed snapshot
      const snapFile = path.join(rootDir, 'prisma/backup/db-snapshot.json.gz');
      if (fs.existsSync(snapFile)) {
        const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(snapFile)).toString('utf8'));
        const expected = snap.tables?.FirRecord?.length ?? 0;
        if (expected && firs < expected) {
          bad(`FirRecord has ${firs} of ${expected} expected records — run: npm run db:bootstrap -- --force`);
          problems++;
        }
      }
    }
  } catch (err) {
    bad(`cannot connect: ${err.message}`);
    problems++;
  } finally {
    await client.end().catch(() => {});
  }
}

// 4. storage
const storageDir = path.join(rootDir, 'prisma', 'storage');
const storageOk = fs.existsSync(storageDir) && fs.readdirSync(storageDir).length > 0;
if (storageOk) ok('prisma/storage present'); else warn('prisma/storage empty — run: npm run db:bootstrap');

// 5. summary
console.log('');
if (problems === 0) {
  console.log('RESULT: healthy — start the app with: npm run start:safe (or npm run dev)');
} else {
  console.log(`RESULT: ${problems} problem(s). Fix the FAIL lines above, then run: npm run db:bootstrap -- --force`);
  process.exitCode = 1;
}
console.log('');
