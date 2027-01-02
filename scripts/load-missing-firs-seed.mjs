// Load the FIRs that exist only in the operational database (Chandni Bagh,
// Cyber Crime Panipat and Industrial Sector 29 Panipat) into a fresh install.
//
// The seed is generated from the live register and skipped by the station seeds:
//   prisma/firs-missing-cbg-cyber-ind29-seed.json
// (3989 records: the DB-only FIRs plus the 35 Chandni Bagh 2024 gap FIRs and its
// 17.07.2024 zero FIR.)
//
// The shared loader merges by id or by (firNumber + station fingerprint), so a
// re-run updates the same row instead of creating a duplicate number.
//
//   npm run db:load-missing-firs                      # dry run
//   npm run db:load-missing-firs -- --apply           # write
//   npm run db:load-missing-firs -- --apply --ensure  # write only when the
//       register is not loaded yet: startup path, one cheap id check once the
//       ~4,000 rows exist, so a container restart is not a re-merge
//
// deploy/start-cms.sh runs `--apply --ensure` on every container start, so a
// fresh database gets the DB-only FIRs without a manual command (the seed was
// committed but nothing ever loaded it, so the test/live DBs missed all 3,989).
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import { loadFirSeed } from "./fir-seed-loader.mjs";

loadEnv(process.cwd());

const SEED = path.join(process.cwd(), "prisma", "firs-missing-cbg-cyber-ind29-seed.json");
const apply = process.argv.includes("--apply");
const ensure = process.argv.includes("--ensure");
const prisma = new PrismaClient();

// How many of the seed's ids already exist? One query with the whole id list as
// a JSONB array — an 80 MB seed parses in ~1s, a per-id probe would be ~4,000
// round trips.
async function presentCount(ids) {
  const rows = await prisma.$queryRaw`
    SELECT count(*)::int AS present
      FROM "FirRecord"
     WHERE id IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`;
  return Number(rows[0]?.present ?? 0);
}

try {
  if (!fs.existsSync(SEED)) {
    console.log(`[missing-firs] seed not found at ${SEED} — skipping`);
  } else if (ensure) {
    const seed = JSON.parse(fs.readFileSync(SEED, "utf8"));
    const ids = seed.map((record) => record?.id).filter(Boolean);
    const present = await presentCount(ids);
    if (present >= ids.length) {
      console.log(`[missing-firs] all ${ids.length} seed rows already present — nothing to do`);
    } else {
      console.log(`[missing-firs] ${present}/${ids.length} seed rows present — loading the rest`);
      await loadFirSeed(prisma, {
        seedPath: SEED,
        apply,
        label: "missing-firs",
        onlyMissing: true,
        timeoutMs: 900000,
        log: (line) => console.log(line),
      });
    }
  } else {
    await loadFirSeed(prisma, {
      seedPath: SEED,
      apply,
      label: "missing-firs",
      timeoutMs: 900000,
      log: (line) => console.log(line),
    });
  }
} finally {
  await prisma.$disconnect();
}
