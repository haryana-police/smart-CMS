// Make a fresh clone/deploy behave exactly like the machine the snapshot was
// exported from. Runs automatically before `npm run dev` and `npm start`; it is
// a fast no-op once the data is present.
//
//   npm run db:bootstrap                   restore only when the database is empty
//   npm run db:bootstrap -- --force --yes  wipe the snapshot tables and reload
//   npm run db:bootstrap -- --check        report state and exit (no changes)
//
// What it does, in order:
//   1. creates .env.local from .env.example when missing, generating secrets
//   2. extracts prisma/backup/cms-storage.tgz when prisma/storage is missing
//   3. creates the schema when needed, then loads prisma/backup/db-snapshot.json.gz
//      (all FIRs, users, registers) when the database is empty
//
// Data preservation: it never deletes existing rows unless BOTH --force and
// --yes are passed (or CMS_ALLOW_DESTRUCTIVE_BOOTSTRAP=true), and even then it
// first writes a JSON backup of the current rows to prisma/backup/.
// A database that has users/complaints/GD rows but no FIR rows is NOT treated
// as empty any more: wiping it used to erase every user-created record.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { loadEnv } from './load-env.mjs';
import { SNAPSHOT_TABLES } from './db-snapshot-tables.mjs';

const rootDir = path.resolve(import.meta.dirname, '..');
const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const checkOnly = args.has('--check');

const snapshotFile = path.join(rootDir, 'prisma', 'backup', 'db-snapshot.json.gz');
const storageArchive = path.join(rootDir, 'prisma', 'backup', 'cms-storage.tgz');
const storageDir = path.join(rootDir, 'prisma', 'storage');
const BATCH_SIZE = 200;
const confirmedDestructive = args.has('--yes') || process.env.CMS_ALLOW_DESTRUCTIVE_BOOTSTRAP === 'true';

const log = msg => console.log(`[bootstrap] ${msg}`);
const warn = msg => console.warn(`[bootstrap] ${msg}`);

// ---------------------------------------------------------------- environment
function ensureEnvLocal() {
  const envLocal = path.join(rootDir, '.env.local');
  const envExample = path.join(rootDir, '.env.example');
  if (fs.existsSync(envLocal) || !fs.existsSync(envExample)) return;
  let text = fs.readFileSync(envExample, 'utf8');
  const secret = crypto.randomBytes(32).toString('hex');
  const invSecret = crypto.randomBytes(32).toString('hex');
  text = text
    .replace(/^CMS_SESSION_SECRET=.*$/m, `CMS_SESSION_SECRET=${secret}`)
    .replace(/^CMS_DEVELOPER_ADMIN_PASSWORD=.*$/m, `CMS_DEVELOPER_ADMIN_PASSWORD=${crypto.randomBytes(12).toString('base64url')}`)
    .replace(/^AI_INVESTIGATION_SSO_SECRET=.*$/m, `AI_INVESTIGATION_SSO_SECRET=${invSecret}`);
  fs.writeFileSync(envLocal, text);
  log('created .env.local from .env.example — set POSTGRES_DATABASE_URL before starting');
}

// ------------------------------------------------------------------- storage
function ensureStorage() {
  const hasContent = fs.existsSync(storageDir) && fs.readdirSync(storageDir).length > 0;
  if (hasContent || !fs.existsSync(storageArchive)) return;
  if (checkOnly) return log('prisma/storage is empty (use without --check to extract)');
  const result = spawnSync('tar', ['-xzf', storageArchive, '-C', rootDir], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status === 0) log('restored prisma/storage from prisma/backup/cms-storage.tgz');
  else warn('could not extract prisma/backup/cms-storage.tgz — evidence files will be missing');
}

// ------------------------------------------------------------------------ db
function dbUrl() {
  return process.env.POSTGRES_DATABASE_URL || '';
}

async function withClient(url, fn) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function tableExists(client, table) {
  const r = await client.query('SELECT to_regclass($1) AS reg', [`public."${table}"`]);
  return r.rows[0].reg !== null;
}

async function ensureSchema(client) {
  // Prefer the committed dump: it reproduces the exact schema, including the
  // GENERATED ALWAYS columns and indexes that `prisma db push` cannot express.
  const schemaFile = path.join(rootDir, 'prisma', 'backup', 'schema.sql');
  if (fs.existsSync(schemaFile)) {
    const sql = fs
      .readFileSync(schemaFile, 'utf8')
      .split(/\r?\n/)
      .filter(line => !line.trimStart().startsWith('\\')) // psql meta-commands
      .join('\n');
    await client.query(sql);
    log('created schema from prisma/backup/schema.sql');
    return;
  }
  log('database schema is missing — creating it with prisma db push');
  const result = spawnSync('npx', ['prisma', 'db', 'push', '--skip-generate', '--accept-data-loss'], {
    stdio: 'inherit',
    cwd: rootDir,
    shell: process.platform === 'win32',
    env: process.env,
  });
  if (result.status !== 0) throw new Error('prisma db push failed');
}

async function restoreSnapshot(client, snapshot) {
  await client.query('BEGIN');
  try {
    // Delete children first so foreign keys stay satisfied.
    for (const spec of [...SNAPSHOT_TABLES].reverse()) {
      await client.query(`DELETE FROM "${spec.name}"`);
    }
    for (const spec of SNAPSHOT_TABLES) {
      const rows = snapshot.tables[spec.name] || [];
      // Generated columns are derived by PostgreSQL from payload; never write them.
      const insertColumns = spec.columns.filter(c => !c.generated);
      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const batch = rows.slice(i, i + BATCH_SIZE);
        const params = insertColumns.map(col => batch.map(row => row[spec.columns.indexOf(col)] ?? null));
        const placeholders = insertColumns.map((_, col) => `$${col + 1}::text[]`).join(', ');
        const aliases = insertColumns.map((_, i2) => `"c${i2}"`).join(', ');
        const inserts = insertColumns.map(c => `"${c.name}"`).join(', ');
        const selects = insertColumns.map((c, i2) => `u."c${i2}"::${c.type}`).join(', ');
        await client.query(
          `INSERT INTO "${spec.name}" (${inserts}) SELECT ${selects} FROM unnest(${placeholders}) AS u(${aliases})`,
          params,
        );
      }
      log(`loaded ${spec.name}: ${rows.length} rows`);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

// ------------------------------------------------------------------- data guard
// Row counts for every snapshot table that already exists in the database.
async function countRows(client) {
  const counts = {};
  for (const spec of SNAPSHOT_TABLES) {
    if (spec.name === '_prisma_migrations') continue;
    if (!(await tableExists(client, spec.name))) continue;
    const r = await client.query(`SELECT count(*)::bigint AS n FROM "${spec.name}"`);
    counts[spec.name] = Number(r.rows[0].n);
  }
  return counts;
}

function summarize(counts) {
  const rows = Object.entries(counts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return 'no rows';
  const shown = rows.slice(0, 6).map(([name, n]) => `${name}=${n}`).join(', ');
  return rows.length > 6 ? `${shown}, …` : shown;
}

// A destructive restore must never be the only copy of the data it deletes.
async function backupCurrentData(client, counts) {
  const dir = path.join(rootDir, 'prisma', 'backup');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(dir, `pre-bootstrap-${stamp}.json`);
  const tables = {};
  for (const spec of SNAPSHOT_TABLES) {
    if (!counts[spec.name]) continue;
    const r = await client.query(`SELECT * FROM "${spec.name}"`);
    tables[spec.name] = r.rows;
  }
  fs.writeFileSync(file, JSON.stringify({ takenAt: new Date().toISOString(), tables }), 'utf8');
  log(`backed up ${Object.keys(tables).length} tables to ${path.relative(rootDir, file)} before wiping`);
}

async function main() {
  ensureEnvLocal();
  loadEnv(rootDir);
  ensureStorage();

  const url = dbUrl();
  if (!url) {
    warn('POSTGRES_DATABASE_URL is not set — skipping data bootstrap');
    return;
  }

  const snapshot = fs.existsSync(snapshotFile)
    ? JSON.parse(zlib.gunzipSync(fs.readFileSync(snapshotFile)).toString('utf8'))
    : null;
  const snapshotFirs = snapshot?.tables?.FirRecord?.length ?? 0;

  await withClient(url, async client => {
    const exists = await tableExists(client, 'FirRecord');
    if (!exists) {
      if (checkOnly) return log('schema missing (run without --check to create and load data)');
      await ensureSchema(client);
    }

    const counts = await countRows(client);
    const total = Object.values(counts).reduce((sum, n) => sum + n, 0);

    // A restore deletes every row in the snapshot tables, so it may only run on
    // a genuinely empty database. A database with users/complaints/GD but no
    // FIRs is NOT empty: restoring there used to erase all user-created data.
    if (exists && total > 0 && !force) {
      log(`database already has data (${summarize(counts)}) — nothing to restore`);
      return;
    }

    if (exists && total > 0) {
      if (!snapshot) {
        warn('prisma/backup/db-snapshot.json.gz is missing — cannot restore FIR data');
        return;
      }
      if (!confirmedDestructive) {
        warn(`--force would DELETE all ${total} rows in the snapshot tables and reload the seed snapshot.`);
        warn('refusing: pass --yes (or CMS_ALLOW_DESTRUCTIVE_BOOTSTRAP=true) only when that data loss is intended.');
        return;
      }
      if (checkOnly) {
        return log(`--force would replace ${total} rows (${summarize(counts)}) with the snapshot`);
      }
      log(`--force: replacing ${total} rows (${summarize(counts)})`);
      await backupCurrentData(client, counts);
    }

    if (!snapshot) {
      warn('prisma/backup/db-snapshot.json.gz is missing — cannot restore FIR data');
      return;
    }
    if (checkOnly) return log(`database is empty; snapshot holds ${snapshotFirs} FIR records (run without --check to load)`);

    log(`restoring ${snapshotFirs} FIR records and reference data from snapshot`);
    await restoreSnapshot(client, snapshot);
    const final = await countRows(client);
    log(`done — FirRecord now has ${final.FirRecord ?? 0} rows`);
  });
}

main().catch(err => {
  // Never block `npm run dev`/`npm start`; print a clear warning instead.
  warn(`data bootstrap failed: ${err.message}`);
  warn('the app will start with whatever data the database already holds');
  process.exit(0);
});
