// Loads the 41 FIR records imported/updated on 2026-12-19 into PostgreSQL:
//   - PS Cyber Crime Panipat: FIR/0153/2026 (PDF updated) + 0154-0171
//   - PS Chandni Bagh Panipat: FIR/0569-0576
//   - PS Industrial Sector 29 Panipat: FIR/0487-0500
//
//   npm run db:load-fir-records              # dry run
//   npm run db:load-fir-records -- --apply   # write
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import { loadFirSeed } from "./fir-seed-loader.mjs";

loadEnv(process.cwd());
const SEED = path.join(process.cwd(), "prisma", "fir-records-2026-12-19-seed.json");

async function main() {
  const prisma = new PrismaClient();
  try {
    const before = await prisma.$queryRaw`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE payload->>'policeStation' = 'PS Cyber Crime Panipat')::int AS cyber,
             count(*) FILTER (WHERE payload->>'policeStation' = 'PS Chandni Bagh Panipat')::int AS chandni,
             count(*) FILTER (WHERE payload->>'policeStation' = 'PS Industrial Sector 29 Panipat')::int AS ind29
        FROM "FirRecord"`;
    await loadFirSeed(prisma, {
      seedPath: SEED,
      apply: process.argv.includes("--apply"),
      label: "fir-records-2026-12-19",
      log: (line) => console.log(line),
    });
    const after = await prisma.$queryRaw`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE payload->>'policeStation' = 'PS Cyber Crime Panipat')::int AS cyber,
             count(*) FILTER (WHERE payload->>'policeStation' = 'PS Chandni Bagh Panipat')::int AS chandni,
             count(*) FILTER (WHERE payload->>'policeStation' = 'PS Industrial Sector 29 Panipat')::int AS ind29
        FROM "FirRecord"`;
    const b = before[0];
    const a = after[0];
    console.log(
      `[fir-records-2026-12-19] FirRecord total=${a.total} cyber=${a.cyber} chandni=${a.chandni} ind29=${a.ind29}` +
        ` (before ${b.total}/${b.cyber}/${b.chandni}/${b.ind29})`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("[fir-records-2026-12-19] failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
