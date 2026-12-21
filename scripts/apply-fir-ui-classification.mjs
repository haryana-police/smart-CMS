// Applies the diary-based FIR workflow classification (trackingState) from
// prisma/data/fir-ui-classification-20261221.sql. Idempotent: the SQL only
// updates the listed FIR ids and skips rows already at the desired state.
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

const sqlFile = path.join(process.cwd(), "prisma", "data", "fir-ui-classification-20261221.sql");
const client = new pg.Client({ connectionString: databaseUrl });

try {
  await client.connect();
  const sql = fs.readFileSync(sqlFile, "utf8");
  const result = await client.query(sql);
  const changed = Number(result.rows?.[0]?.changed ?? 0);
  console.log(
    changed > 0
      ? `[fir-ui-classification] applied ${changed} FIR tracking-state update${changed === 1 ? "" : "s"}.`
      : "[fir-ui-classification] already up to date.",
  );
} catch (error) {
  // Keep app startup resilient: the register can still load the existing data.
  console.warn(
    "[fir-ui-classification] skipped:",
    error instanceof Error ? error.message : String(error),
  );
} finally {
  await client.end().catch(() => {});
}
