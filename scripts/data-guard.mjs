// Deploy data guard: proves that a redeploy did not shrink the database.
//
//   node scripts/data-guard.mjs --snapshot /path/baseline.json   # before deploy
//   node scripts/data-guard.mjs --verify   /path/baseline.json   # after deploy
//
// `--snapshot` stores the row count of every base table in the public schema
// plus a fingerprint of the database itself (name + pg_database OID).
// `--verify` re-counts them and fails (exit 1) when:
//   - the database fingerprint changed (the previous database was replaced or
//     recreated, so its user data is gone), or
//   - any table lost rows or disappeared.
// New tables are fine; only shrinking is a failure. `--allow-loss` downgrades a
// row-count failure to a warning. `--fingerprint-only` only fails on a replaced
// database (used for the persistent last-known marker, where officers may have
// legitimately deleted a record between restarts).
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { loadEnv } from './load-env.mjs';

loadEnv(process.cwd());

const args = process.argv.slice(2);
const snapshotPath = args[args.indexOf('--snapshot') + 1];
const verifyPath = args[args.indexOf('--verify') + 1];
const allowLoss = args.includes('--allow-loss');
const fingerprintOnly = args.includes('--fingerprint-only');
const wantsSnapshot = args.includes('--snapshot');
const wantsVerify = args.includes('--verify');

const log = message => console.log(`[data-guard] ${message}`);
const fail = message => {
  console.error(`[data-guard] ${message}`);
  process.exit(1);
};

if (!wantsSnapshot && !wantsVerify) {
  console.error(
    'Usage: node scripts/data-guard.mjs --snapshot <file> | --verify <file> [--fingerprint-only] [--allow-loss]',
  );
  process.exit(2);
}

const databaseUrl = process.env.POSTGRES_DATABASE_URL;
if (!databaseUrl) fail('POSTGRES_DATABASE_URL is not set — cannot check data.');

async function withClient(fn) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end().catch(() => {});
  }
}

async function fingerprint(client) {
  const result = await client.query(
    `SELECT current_database() AS database, oid::text AS oid
       FROM pg_database WHERE datname = current_database()`,
  );
  const row = result.rows[0] ?? {};
  return { database: row.database ?? null, oid: row.oid ?? null };
}

async function tableCounts(client) {
  const tables = await client.query(`
    SELECT table_name
      FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_type = 'BASE TABLE'
       AND table_name <> '_prisma_migrations'
     ORDER BY table_name
  `);
  const counts = {};
  for (const { table_name: table } of tables.rows) {
    const result = await client.query(`SELECT count(*)::bigint AS n FROM "${table}"`);
    counts[table] = Number(result.rows[0].n);
  }
  return counts;
}

const totals = counts => ({
  tables: Object.keys(counts).length,
  rows: Object.values(counts).reduce((sum, n) => sum + n, 0),
});

async function writeSnapshot() {
  if (!snapshotPath) fail('--snapshot needs a file path.');
  const payload = await withClient(async client => ({
    takenAt: new Date().toISOString(),
    ...(await fingerprint(client)),
    tables: await tableCounts(client),
  }));
  fs.mkdirSync(path.dirname(path.resolve(snapshotPath)), { recursive: true });
  fs.writeFileSync(snapshotPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  const sum = totals(payload.tables);
  log(
    `baseline saved: ${sum.tables} tables, ${sum.rows} rows, database ${payload.database} (oid ${payload.oid}) -> ${snapshotPath}`,
  );
}

async function verify() {
  if (!verifyPath) fail('--verify needs the baseline file path.');
  if (!fs.existsSync(verifyPath)) {
    log(`no baseline at ${verifyPath} — skipping verification`);
    return;
  }
  const baseline = JSON.parse(fs.readFileSync(verifyPath, 'utf8'));
  const before = baseline.tables ?? {};
  const current = await withClient(async client => ({
    fingerprint: await fingerprint(client),
    tables: await tableCounts(client),
  }));

  const replaced =
    baseline.oid && current.fingerprint.oid && String(baseline.oid) !== String(current.fingerprint.oid);

  const lost = [];
  for (const [table, count] of Object.entries(before)) {
    if (!(table in current.tables)) {
      lost.push(`${table}: ${count} rows -> table missing`);
    } else if (current.tables[table] < count) {
      lost.push(`${table}: ${count} -> ${current.tables[table]} rows (${count - current.tables[table]} lost)`);
    }
  }

  const beforeSum = totals(before);
  const afterSum = totals(current.tables);

  if (replaced) {
    console.error('[data-guard] DATABASE REPLACED:');
    console.error(
      `  - baseline database ${baseline.database} (oid ${baseline.oid}) -> current ${current.fingerprint.database} (oid ${current.fingerprint.oid})`,
    );
    console.error('  - the previous database was recreated or the connection string now points elsewhere,');
    console.error('    so every user-created row in it is unreachable. Restore the pre-deploy dump.');
    if (!allowLoss) process.exit(1);
  }

  if (!lost.length) {
    log(
      `OK — no table lost rows (${beforeSum.rows} -> ${afterSum.rows} rows, ` +
        `${beforeSum.tables} -> ${afterSum.tables} tables).`,
    );
    return;
  }

  // Between two starts officers may legitimately delete a record; only a
  // replaced database is fatal in fingerprint-only mode.
  if (fingerprintOnly) return;

  console.error('[data-guard] DATA LOSS DETECTED:');
  for (const line of lost) console.error(`  - ${line}`);

  if (allowLoss) {
    console.warn('[data-guard] --allow-loss set: continuing despite the losses above.');
    return;
  }
  console.error(
    '[data-guard] The deploy removed rows that existed before it. Restore the pre-deploy dump ' +
      '(deploy/backup-cms.sh) before serving traffic. If this loss was intentional, re-run with --allow-loss.',
  );
  process.exit(1);
}

try {
  if (wantsSnapshot) await writeSnapshot();
  if (wantsVerify) await verify();
} catch (error) {
  console.error(`[data-guard] failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(2);
}
