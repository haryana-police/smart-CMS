import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { normalizeFirPayload } from "./fir-record-payload.mjs";
import {
  loadActiveShoIndex,
  loadUserIdSet,
  resolveStationSho,
  withSeedShoOwner,
} from "./fir-owner-defaults.mjs";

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

const seedPath = path.resolve(process.cwd(), "prisma", "chandinibagh-2024-seed.json");
if (!fs.existsSync(seedPath)) {
  console.log("[chandinibagh-2024-sync] prisma/chandinibagh-2024-seed.json not found; skipping.");
  process.exit(0);
}

if (!process.env.POSTGRES_DATABASE_URL) {
  console.log("[chandinibagh-2024-sync] POSTGRES_DATABASE_URL not set; skipping.");
  process.exit(0);
}

const records = JSON.parse(fs.readFileSync(seedPath, "utf8"));
const prisma = new PrismaClient();

try {
  const maxPosRow = await prisma.firRecord.aggregate({ _max: { position: true } });
  let nextPos = BigInt(maxPosRow._max.position || 0) + 1n;
  let created = 0;
  let updated = 0;
  const shoIndex = await loadActiveShoIndex(prisma);
  const validUserIds = await loadUserIdSet(prisma);

  for (const raw of records) {
    let payload = normalizeFirPayload(raw);
    const stationSho = resolveStationSho(shoIndex, payload.policeStation);
    const existing = await prisma.firRecord.findUnique({ where: { id: payload.id } });
    if (existing) {
      // Keep a live app-created owner; fill a missing/stale owner from the
      // station SHO (seed default).
      const existingOwnerId = String(existing.payload?.createdById || "").trim();
      if (existingOwnerId && validUserIds.has(existingOwnerId)) {
        payload = {
          ...payload,
          createdById: existing.payload.createdById,
          createdByName: existing.payload.createdByName,
        };
      } else {
        payload = withSeedShoOwner(payload, stationSho, {
          recordId: payload.id,
          validUserIds,
        }).payload;
      }
      await prisma.firRecord.update({
        where: { id: payload.id },
        data: { payload },
      });
      updated++;
    } else {
      payload = withSeedShoOwner(payload, stationSho, {
        recordId: payload.id,
        force: true,
      }).payload;
      await prisma.firRecord.create({
        data: {
          id: payload.id,
          position: nextPos++,
          payload,
        },
      });
      created++;
    }
  }
  console.log(`[chandinibagh-2024-sync] Done. Created: ${created}, Updated: ${updated}`);
} finally {
  await prisma.$disconnect();
}
