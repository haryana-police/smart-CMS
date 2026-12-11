import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { normalizeFirPayload } from "./fir-record-payload.mjs";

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

const seedPath = path.resolve(process.cwd(), "prisma", "fir-76-2024-seed.json");
if (!fs.existsSync(seedPath)) {
  console.log("[fir-76-sync] prisma/fir-76-2024-seed.json not found; skipping.");
  process.exit(0);
}

if (!process.env.POSTGRES_DATABASE_URL) {
  console.log("[fir-76-sync] POSTGRES_DATABASE_URL not set; skipping.");
  process.exit(0);
}

const payload = normalizeFirPayload(JSON.parse(fs.readFileSync(seedPath, "utf8")));
const firId = payload.id;
const prisma = new PrismaClient();

try {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.firRecord.findUnique({
      where: { id: firId },
      select: { id: true },
    });

    if (existing) {
      await tx.$executeRaw`
        UPDATE "FirRecord"
        SET payload = ${JSON.stringify(payload)}::jsonb
        WHERE id = ${firId}
      `;
    } else {
      const maxPosRows = await tx.$queryRaw`
        SELECT COALESCE(MAX(position), 0)::bigint AS max_pos FROM "FirRecord"
      `;
      const nextPos = BigInt(maxPosRows[0]?.max_pos ?? 0) + 1n;
      await tx.$executeRaw`
        INSERT INTO "FirRecord" (id, position, payload)
        VALUES (${firId}, ${nextPos}, ${JSON.stringify(payload)}::jsonb)
      `;
    }

    await tx.$executeRaw`DELETE FROM "FirCaseDiary" WHERE "firId" = ${firId}`;
  });
  console.log(`[fir-76-sync] Synced ${payload.firNumber} (${firId}) into PostgreSQL.`);
} catch (error) {
  console.error("[fir-76-sync] Failed to sync FIR 0076/2024:", error);
} finally {
  await prisma.$disconnect();
}
