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
//   npm run db:load-missing-firs              # dry run
//   npm run db:load-missing-firs -- --apply   # write
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import { loadFirSeed } from "./fir-seed-loader.mjs";

loadEnv(process.cwd());

const apply = process.argv.includes("--apply");
const prisma = new PrismaClient();

try {
  await loadFirSeed(prisma, {
    seedPath: path.join(process.cwd(), "prisma", "firs-missing-cbg-cyber-ind29-seed.json"),
    apply,
    label: "missing-firs",
    log: (line) => console.log(line),
  });
} finally {
  await prisma.$disconnect();
}
