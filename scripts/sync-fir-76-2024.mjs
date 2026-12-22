// One-shot import of FIR 0076/2024 (prisma/fir-76-2024-seed.json).
//
// This runs from deploy/start-cms.sh on EVERY start, so it must be
// non-destructive. Data-preservation contract:
//   - an existing FIR is never replaced; the seed only fills keys that are
//     missing from the stored payload, so officer edits (assignment, status,
//     investigation notes, documents) survive every redeploy;
//   - FirCaseDiary rows are never deleted here. The previous version ran
//     `DELETE FROM "FirCaseDiary"` on every start and wiped the diary entries
//     officers had added to this case;
//   - `--force` replaces the payload from the seed, but still keeps the
//     app-managed keys listed in PRESERVED_KEYS and never touches the diary.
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

const seedPath = path.resolve(process.cwd(), "prisma", "fir-76-2024-seed.json");
if (!fs.existsSync(seedPath)) {
  console.log("[fir-76-sync] prisma/fir-76-2024-seed.json not found; skipping.");
  process.exit(0);
}

if (!process.env.POSTGRES_DATABASE_URL) {
  console.log("[fir-76-sync] POSTGRES_DATABASE_URL not set; skipping.");
  process.exit(0);
}

const force = process.argv.includes("--force");
let payload = normalizeFirPayload(JSON.parse(fs.readFileSync(seedPath, "utf8")));
const firId = payload.id;

// Keys the application owns after the import; a seed must never win over them.
const PRESERVED_KEYS = [
  "assignedIoId", "assignedIoName", "assignedIoRank", "assignedIoBeltNumber", "assignedIoPno",
  "assignedIoPhone", "assignedAt", "assignedDirections", "ioAssignmentPending", "trackingState",
  "status", "timeline", "documents", "auditTrail", "caseDiaries",
  "createdById", "createdByName",
];

function pick(source, keys) {
  return Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
}

// Default: the stored payload is the base, the seed only fills blanks.
function mergePayload(existing, seed) {
  const merged = { ...existing };
  for (const [key, value] of Object.entries(seed)) {
    if (merged[key] === undefined || merged[key] === null || merged[key] === "") merged[key] = value;
  }
  return merged;
}

// --force: the seed is the base, but the app-managed keys stay.
function replacePayload(existing, seed) {
  return { ...seed, ...pick(existing, PRESERVED_KEYS) };
}

const prisma = new PrismaClient();
// Seed-loaded FIRs default to the active SHO of their police station as owner.
const shoIndex = await loadActiveShoIndex(prisma);
const validUserIds = await loadUserIdSet(prisma);
const stationSho = resolveStationSho(shoIndex, payload.policeStation);

try {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.firRecord.findUnique({
      where: { id: firId },
      select: { payload: true },
    });

    if (!existing) {
      const maxPosRows = await tx.$queryRaw`
        SELECT COALESCE(MAX(position), 0)::bigint AS max_pos FROM "FirRecord"
      `;
      const nextPos = BigInt(maxPosRows[0]?.max_pos ?? 0) + 1n;
      payload = withSeedShoOwner(payload, stationSho, { recordId: firId, force: true }).payload;
      await tx.$executeRaw`
        INSERT INTO "FirRecord" (id, position, payload)
        VALUES (${firId}, ${nextPos}, ${JSON.stringify(payload)}::jsonb)
      `;
      console.log(`[fir-76-sync] inserted ${payload.firNumber} (${firId}).`);
      return;
    }

    const stored = existing.payload && typeof existing.payload === "object" ? existing.payload : {};
    let next = force ? replacePayload(stored, payload) : mergePayload(stored, payload);
    // Keep a live app-created owner; fill a missing/stale owner from the SHO.
    next = withSeedShoOwner(next, stationSho, { recordId: firId, validUserIds }).payload;
    if (JSON.stringify(next) === JSON.stringify(stored)) {
      console.log(`[fir-76-sync] ${payload.firNumber} already present; app data left untouched.`);
      return;
    }

    await tx.$executeRaw`
      UPDATE "FirRecord"
      SET payload = ${JSON.stringify(next)}::jsonb
      WHERE id = ${firId}
    `;
    console.log(
      `[fir-76-sync] ${payload.firNumber} ${force ? "payload refreshed (app-managed keys kept)" : "missing fields filled"}; case diary untouched.`,
    );
  });
} catch (error) {
  console.error("[fir-76-sync] Failed to sync FIR 0076/2024:", error);
} finally {
  await prisma.$disconnect();
}
