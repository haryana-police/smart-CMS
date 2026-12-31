import { prisma } from "@/lib/prisma";
import { isMyFilesAdmin } from "@/lib/myFilesAuth";
import type { UserSession } from "@/types";

export interface PersonalFirFileMeta {
  id: string;
  ownerId: string;
  ownerName: string;
  district: string | null;
  policeStation: string | null;
  firNumber: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalFirFileFull extends PersonalFirFileMeta {
  dataUrl: string;
}

let tableEnsured = false;

/**
 * Ensures the PostgreSQL PersonalFirFile table exists (idempotent).
 * Keeps My Files completely isolated from FirRecord so there is zero
 * possibility of pendency or register leakage.
 */
export async function ensurePersonalFirFileTable(): Promise<void> {
  if (tableEnsured) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PersonalFirFile" (
      "id" TEXT NOT NULL,
      "ownerId" TEXT NOT NULL,
      "ownerName" TEXT NOT NULL,
      "district" TEXT,
      "policeStation" TEXT,
      "firNumber" TEXT NOT NULL,
      "fileName" TEXT NOT NULL,
      "mimeType" TEXT NOT NULL DEFAULT 'application/pdf',
      "fileSize" INTEGER NOT NULL DEFAULT 0,
      "notes" TEXT NOT NULL DEFAULT '',
      "dataUrl" TEXT NOT NULL,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "PersonalFirFile_pkey" PRIMARY KEY ("id")
    );
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "PersonalFirFile_ownerId_updatedAt_idx"
    ON "PersonalFirFile"("ownerId", "updatedAt");
  `);
  tableEnsured = true;
}

function toMeta(row: {
  id: string;
  ownerId: string;
  ownerName: string;
  district: string | null;
  policeStation: string | null;
  firNumber: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  notes: string;
  createdAt: Date | string;
  updatedAt: Date | string;
}): PersonalFirFileMeta {
  return {
    id: row.id,
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    district: row.district,
    policeStation: row.policeStation,
    firNumber: row.firNumber,
    fileName: row.fileName,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    notes: row.notes || "",
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export async function listPersonalFirFiles(
  user: UserSession,
  search?: string,
): Promise<PersonalFirFileMeta[]> {
  await ensurePersonalFirFileTable();
  const isAdmin = isMyFilesAdmin(user);
  const q = String(search || "").trim().toLowerCase();

  const rows = isAdmin
    ? await prisma.$queryRawUnsafe<any[]>(
        `SELECT "id", "ownerId", "ownerName", "district", "policeStation",
                "firNumber", "fileName", "mimeType", "fileSize", "notes",
                "createdAt", "updatedAt"
         FROM "PersonalFirFile"
         ORDER BY "updatedAt" DESC
         LIMIT 500`,
      )
    : await prisma.$queryRawUnsafe<any[]>(
        `SELECT "id", "ownerId", "ownerName", "district", "policeStation",
                "firNumber", "fileName", "mimeType", "fileSize", "notes",
                "createdAt", "updatedAt"
         FROM "PersonalFirFile"
         WHERE "ownerId" = $1
         ORDER BY "updatedAt" DESC
         LIMIT 500`,
        user.id,
      );

  const mapped = rows.map(toMeta);
  if (!q) return mapped;
  return mapped.filter(
    (item) =>
      item.firNumber.toLowerCase().includes(q) ||
      item.fileName.toLowerCase().includes(q) ||
      item.notes.toLowerCase().includes(q) ||
      item.ownerName.toLowerCase().includes(q),
  );
}

export async function getPersonalFirFile(
  user: UserSession,
  id: string,
): Promise<PersonalFirFileFull | null> {
  await ensurePersonalFirFileTable();
  const isAdmin = isMyFilesAdmin(user);
  const rows = await prisma.$queryRawUnsafe<any[]>(
    `SELECT "id", "ownerId", "ownerName", "district", "policeStation",
            "firNumber", "fileName", "mimeType", "fileSize", "notes",
            "dataUrl", "createdAt", "updatedAt"
     FROM "PersonalFirFile"
     WHERE "id" = $1
     LIMIT 1`,
    id,
  );
  const row = rows[0];
  if (!row) return null;
  if (!isAdmin && row.ownerId !== user.id) return null;
  return {
    ...toMeta(row),
    dataUrl: row.dataUrl,
  };
}

export async function createPersonalFirFile(
  user: UserSession,
  input: {
    firNumber: string;
    fileName: string;
    mimeType?: string;
    fileSize?: number;
    notes?: string;
    dataUrl: string;
  },
): Promise<PersonalFirFileMeta> {
  await ensurePersonalFirFileTable();
  const id = `pf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date();
  const mimeType = input.mimeType || "application/pdf";
  const fileSize = Number.isFinite(input.fileSize) ? Math.max(0, Math.round(input.fileSize!)) : 0;
  const notes = (input.notes || "").trim();

  await prisma.$executeRawUnsafe(
    `INSERT INTO "PersonalFirFile"
       ("id", "ownerId", "ownerName", "district", "policeStation",
        "firNumber", "fileName", "mimeType", "fileSize", "notes",
        "dataUrl", "createdAt", "updatedAt")
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    id,
    user.id,
    user.name || "Officer",
    user.district || null,
    user.stationName || null,
    input.firNumber.trim(),
    input.fileName.trim(),
    mimeType,
    fileSize,
    notes,
    input.dataUrl,
    now,
    now,
  );

  return {
    id,
    ownerId: user.id,
    ownerName: user.name || "Officer",
    district: user.district || null,
    policeStation: user.stationName || null,
    firNumber: input.firNumber.trim(),
    fileName: input.fileName.trim(),
    mimeType,
    fileSize,
    notes,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

export async function updatePersonalFirFile(
  user: UserSession,
  id: string,
  input: {
    firNumber?: string;
    fileName?: string;
    notes?: string;
    mimeType?: string;
    fileSize?: number;
    dataUrl?: string;
  },
): Promise<PersonalFirFileMeta | null> {
  const existing = await getPersonalFirFile(user, id);
  if (!existing) return null;

  const firNumber = (input.firNumber ?? existing.firNumber).trim();
  const fileName = (input.fileName ?? existing.fileName).trim();
  const notes = (input.notes ?? existing.notes).trim();
  const mimeType = input.mimeType ?? existing.mimeType;
  const fileSize = input.fileSize ?? existing.fileSize;
  const dataUrl = input.dataUrl ?? existing.dataUrl;
  const now = new Date();

  await prisma.$executeRawUnsafe(
    `UPDATE "PersonalFirFile"
     SET "firNumber" = $1,
         "fileName" = $2,
         "notes" = $3,
         "mimeType" = $4,
         "fileSize" = $5,
         "dataUrl" = $6,
         "updatedAt" = $7
     WHERE "id" = $8`,
    firNumber,
    fileName,
    notes,
    mimeType,
    fileSize,
    dataUrl,
    now,
    id,
  );

  return {
    id: existing.id,
    ownerId: existing.ownerId,
    ownerName: existing.ownerName,
    district: existing.district,
    policeStation: existing.policeStation,
    firNumber,
    fileName,
    mimeType,
    fileSize,
    notes,
    createdAt: existing.createdAt,
    updatedAt: now.toISOString(),
  };
}

export async function deletePersonalFirFile(
  user: UserSession,
  id: string,
): Promise<boolean> {
  const existing = await getPersonalFirFile(user, id);
  if (!existing) return false;
  await prisma.$executeRawUnsafe(
    `DELETE FROM "PersonalFirFile" WHERE "id" = $1`,
    id,
  );
  return true;
}
