import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    const full = path.resolve(process.cwd(), file);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx <= 0) continue;
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

loadEnv();

const seedPath = path.resolve(process.cwd(), "prisma", "panipat-5-accounts-seed.json");
if (!fs.existsSync(seedPath) || !process.env.POSTGRES_DATABASE_URL) {
  console.log("[accounts-5-sync] Seed or POSTGRES_DATABASE_URL missing; skipping.");
  process.exit(0);
}

const accounts = JSON.parse(fs.readFileSync(seedPath, "utf8"));
const prisma = new PrismaClient();
// Data preservation: an account that already exists is left alone, so a role,
// status or unit change made in the admin UI survives every redeploy. The HRMS
// roster sync is the authority for officer data; `--update` re-applies this
// seed explicitly.
const updateExisting = process.argv.includes("--update");

try {
  const units = await prisma.policeUnit.findMany({ select: { id: true, name: true } });
  const unitById = new Map(units.map((u) => [u.id, u.id]));
  const unitByName = new Map(units.map((u) => [u.name.trim().toLowerCase(), u.id]));

  let synced = 0;
  for (const acc of accounts) {
    const resolvedUnitId =
      unitById.get(acc.unitId) ||
      unitByName.get((acc.unit?.name || "").trim().toLowerCase());
    if (!resolvedUnitId) {
      console.warn(`[accounts-5-sync] PoliceUnit not found for ${acc.fullName} (${acc.unitId}); skipping.`);
      continue;
    }

    const existing = await prisma.user.findFirst({
      where: { OR: [{ id: acc.id }, { pno: acc.pno }] },
      select: { id: true },
    });

    if (existing) {
      if (!updateExisting) {
        console.log(`[accounts-5-sync] kept existing account ${acc.pno} (use --update to overwrite).`);
        continue;
      }
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          fullName: acc.fullName,
          rank: acc.rank,
          role: acc.role,
          beltNumber: acc.beltNumber,
          status: acc.status,
          unitId: resolvedUnitId,
        },
      });
    } else {
      await prisma.user.create({
        data: {
          id: acc.id,
          pno: acc.pno,
          beltNumber: acc.beltNumber,
          fullName: acc.fullName,
          rank: acc.rank,
          role: acc.role,
          status: acc.status,
          mobileNumber: acc.mobileNumber,
          email: acc.email,
          passwordHash: acc.passwordHash,
          unitId: resolvedUnitId,
        },
      });
    }
    synced++;
  }
  console.log(`[accounts-5-sync] Synced ${synced}/${accounts.length} Panipat accounts.`);
} catch (error) {
  console.error("[accounts-5-sync] Failed:", error);
} finally {
  await prisma.$disconnect();
}
