// Load the FIRs that exist only in the operational database (Chandni Bagh,
// Cyber Crime Panipat and Industrial Sector 29 Panipat) into a fresh install.
//
// The seeds are generated from the live register and skipped by the station seeds:
//   prisma/firs-missing-cbg-cyber-ind29-seed.json
//   prisma/firs-cbg-2024-gap-seed.json   (the 2024 Chandni Bagh gap + zero FIR)
//
// The shared loader merges by id or by (firNumber + station fingerprint), so a
// re-run updates the same row instead of creating a duplicate number.
//
//   npm run db:load-missing-firs              # dry run
//   npm run db:load-missing-firs -- --apply   # write
import path from "node:path";
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import { loadFirSeed } from "./fir-seed-loader.mjs";

loadEnv(process.cwd());

const apply = process.argv.includes("--apply");
const prisma = new PrismaClient();

try {
  const seeds = [
    ["missing-firs", "firs-missing-cbg-cyber-ind29-seed.json"],
    ["cbg-2024-gap", "firs-cbg-2024-gap-seed.json"],
  ];
  for (const [label, name] of seeds) {
    const seedPath = path.join(process.cwd(), "prisma", name);
    if (!fs.existsSync(seedPath)) continue;
    await loadFirSeed(prisma, {
      seedPath,
      apply,
      label,
      log: (line) => console.log(line),
    });
  }
} finally {
  await prisma.$disconnect();
}
