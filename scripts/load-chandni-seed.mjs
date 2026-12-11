// Loads the signed IIF-I PDFs of PS Chandni Bagh Panipat for 07-09 Dec 2026
// (FIR/0562/2026 - FIR/0566/2026) from prisma/chandni-2026-0562-0566-seed.json.
// The station register stands at FIR/0561/2026, so the seed continues it.
//
//   npm run db:load-chandni               # dry run
//   npm run db:load-chandni -- --apply    # write
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import { loadFirSeed } from "./fir-seed-loader.mjs";

loadEnv(process.cwd());
const SEED = path.join(process.cwd(), "prisma", "chandni-2026-0562-0566-seed.json");

async function main() {
  const prisma = new PrismaClient();
  try {
    await loadFirSeed(prisma, {
      seedPath: SEED,
      apply: process.argv.includes("--apply"),
      label: "chandni",
      log: (line) => console.log(line),
    });
    const after = await prisma.$queryRaw`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE payload->>'policeStation' = 'PS Chandni Bagh Panipat')::int AS station
        FROM "FirRecord"`;
    console.log(`[chandni] FirRecord total=${after[0].total} station=${after[0].station}`);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("[chandni] failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
