// Applies the diary-based FIR workflow classification (trackingState) from
// prisma/data/fir-ui-classification-20261221.sql ONCE per database.
//
// Data preservation: records a completion marker in ImportedJsonDocument so
// subsequent `npm run dev` / `npm start` runs never reset trackingState changes
// made by officers in the UI. Pass `--force` to re-run explicitly.
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { loadEnv } from "./load-env.mjs";

loadEnv(process.cwd());

const databaseUrl = process.env.POSTGRES_DATABASE_URL;
if (!databaseUrl) {
  console.warn("[fir-ui-classification] POSTGRES_DATABASE_URL is not set — skipping.");
  process.exit(0);
}

const force = process.argv.includes("--force");
const markerPath = "deployment/fir-ui-classification-20261221.json";
const sqlFile = path.join(process.cwd(), "prisma", "data", "fir-ui-classification-20261221.sql");
const client = new pg.Client({ connectionString: databaseUrl });

try {
  await client.connect();
  if (!force) {
    const marker = await client
      .query('SELECT path FROM "ImportedJsonDocument" WHERE path = $1 LIMIT 1', [markerPath])
      .catch(() => ({ rowCount: 0 }));
    if (marker.rowCount > 0) {
      console.log("[fir-ui-classification] already applied once; skipping to preserve user trackingState edits.");
      process.exit(0);
    }
  }
  const sql = fs.readFileSync(sqlFile, "utf8");
  await client.query("BEGIN");
  const result = await client.query(sql);
  const changed = Number(result.rows?.[0]?.changed ?? 0);
  await client.query(
    `INSERT INTO "ImportedJsonDocument" (path, payload)
     VALUES ($1, $2::jsonb)
     ON CONFLICT (path) DO UPDATE SET payload = EXCLUDED.payload`,
    [markerPath, JSON.stringify({ completed: true, changed, appliedAt: new Date().toISOString() })],
  );
  await client.query("COMMIT");
  console.log(
    changed > 0
      ? `[fir-ui-classification] applied ${changed} FIR tracking-state update${changed === 1 ? "" : "s"}.`
      : "[fir-ui-classification] already up to date.",
  );
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  // Keep app startup resilient: the register can still load the existing data.
  console.warn(
    "[fir-ui-classification] skipped:",
    error instanceof Error ? error.message : String(error),
  );
} finally {
  await client.end().catch(() => {});
}
