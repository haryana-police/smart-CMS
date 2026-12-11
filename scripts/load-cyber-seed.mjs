// Loads the signed IIF-I PDF of PS Cyber Crime Panipat for FIR/0149/2026
// (07 Dec 2026) from prisma/cyber-2026-0149-seed.json into the FirRecord table.
// The station register stands at FIR/0148/2026, so the seed continues it.
//
//   npm run db:load-cyber               # dry run
//   npm run db:load-cyber -- --apply    # write
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import { loadFirSeed } from "./fir-seed-loader.mjs";

loadEnv(process.cwd());
const SEED = path.join(process.cwd(), "prisma", "cyber-2026-0149-seed.json");

async function main() {
  const prisma = new PrismaClient();
  try {
    await loadFirSeed(prisma, {
      seedPath: SEED,
      apply: process.argv.includes("--apply"),
      label: "cyber",
      log: (line) => console.log(line),
    });
    const after = await prisma.$queryRaw`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE payload->>'policeStation' = 'PS Cyber Crime Panipat')::int AS station
        FROM "FirRecord"`;
    console.log(`[cyber] FirRecord total=${after[0].total} station=${after[0].station}`);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("[cyber] failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
