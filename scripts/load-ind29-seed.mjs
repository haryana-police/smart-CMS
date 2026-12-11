// Loads the signed IIF-I PDFs of PS Industrial Sector 29 Panipat for
// 06-09 Dec 2026 (FIR/0478/2026 - FIR/0486/2026) from
// prisma/ind29-2026-0478-0486-seed.json into the FirRecord table.
//
//   npm run db:load-ind29               # dry run
//   npm run db:load-ind29 -- --apply    # write
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import { loadFirSeed } from "./fir-seed-loader.mjs";

loadEnv(process.cwd());
const SEED = path.join(process.cwd(), "prisma", "ind29-2026-0478-0486-seed.json");

async function main() {
  const prisma = new PrismaClient();
  try {
    const counts = await prisma.$queryRaw`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE payload->>'policeStation' = 'PS Industrial Sector 29 Panipat')::int AS station
        FROM "FirRecord"`;
    await loadFirSeed(prisma, {
      seedPath: SEED,
      apply: process.argv.includes("--apply"),
      label: "ind29",
      log: (line) => console.log(line),
    });
    const after = await prisma.$queryRaw`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE payload->>'policeStation' = 'PS Industrial Sector 29 Panipat')::int AS station
        FROM "FirRecord"`;
    console.log(`[ind29] FirRecord total=${after[0].total} station=${after[0].station} (before ${counts[0].total}/${counts[0].station})`);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("[ind29] failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
