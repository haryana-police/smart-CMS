// Idempotent PostgreSQL DDL for the Special Investigation Team (SIT) tables.
// Runtime uses this ensure step so an existing deployment gets the new tables
// without running a destructive `prisma db push`; fresh installs also carry the
// same DDL at the end of prisma/backup/schema.sql.
const SIT_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS "Sit" (
    "id" TEXT NOT NULL,
    "sitNumber" TEXT NOT NULL,
    "title" TEXT,
    "purpose" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "district" TEXT,
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdByRole" TEXT,
    "createdByStation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "closedByName" TEXT,
    CONSTRAINT "Sit_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Sit_sitNumber_key" ON "Sit"("sitNumber")`,
  `CREATE INDEX IF NOT EXISTS "Sit_status_idx" ON "Sit"("status")`,
  `CREATE INDEX IF NOT EXISTS "Sit_createdById_idx" ON "Sit"("createdById")`,
  `CREATE INDEX IF NOT EXISTS "Sit_district_idx" ON "Sit"("district")`,
  `CREATE TABLE IF NOT EXISTS "SitFir" (
    "id" TEXT NOT NULL,
    "sitId" TEXT NOT NULL,
    "firId" TEXT NOT NULL,
    "firNumber" TEXT,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SitFir_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "SitFir_sitId_firId_key" ON "SitFir"("sitId", "firId")`,
  `CREATE INDEX IF NOT EXISTS "SitFir_firId_idx" ON "SitFir"("firId")`,
  `CREATE INDEX IF NOT EXISTS "SitFir_sitId_idx" ON "SitFir"("sitId")`,
  `DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SitFir_sitId_fkey') THEN
      ALTER TABLE "SitFir" ADD CONSTRAINT "SitFir_sitId_fkey"
        FOREIGN KEY ("sitId") REFERENCES "Sit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
  END $$`,
  `CREATE TABLE IF NOT EXISTS "SitMember" (
    "id" TEXT NOT NULL,
    "sitId" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "rank" TEXT,
    "pno" TEXT,
    "role" TEXT,
    "policeStation" TEXT,
    "policeStationId" TEXT,
    "district" TEXT,
    "isCustom" BOOLEAN NOT NULL DEFAULT false,
    "isHead" BOOLEAN NOT NULL DEFAULT false,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SitMember_pkey" PRIMARY KEY ("id")
  )`,
  `ALTER TABLE "SitMember" ADD COLUMN IF NOT EXISTS "isHead" BOOLEAN NOT NULL DEFAULT false`,
  `CREATE INDEX IF NOT EXISTS "SitMember_sitId_idx" ON "SitMember"("sitId")`,
  `CREATE INDEX IF NOT EXISTS "SitMember_userId_idx" ON "SitMember"("userId")`,
  `DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SitMember_sitId_fkey') THEN
      ALTER TABLE "SitMember" ADD CONSTRAINT "SitMember_sitId_fkey"
        FOREIGN KEY ("sitId") REFERENCES "Sit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
  END $$`,
  `CREATE TABLE IF NOT EXISTS "SitTimelineEntry" (
    "id" TEXT NOT NULL,
    "sitId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SitTimelineEntry_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "SitTimelineEntry_sitId_createdAt_idx" ON "SitTimelineEntry"("sitId", "createdAt")`,
  `DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SitTimelineEntry_sitId_fkey') THEN
      ALTER TABLE "SitTimelineEntry" ADD CONSTRAINT "SitTimelineEntry_sitId_fkey"
        FOREIGN KEY ("sitId") REFERENCES "Sit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
  END $$`,
  `CREATE TABLE IF NOT EXISTS "SitReport" (
    "id" TEXT NOT NULL,
    "sitId" TEXT NOT NULL,
    "reportNumber" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "findings" TEXT,
    "recommendations" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "submittedById" TEXT NOT NULL,
    "submittedByName" TEXT NOT NULL,
    "submittedByRank" TEXT,
    "submittedByRole" TEXT,
    "submittedToId" TEXT NOT NULL,
    "submittedToName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SitReport_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "SitReport_sitId_createdAt_idx" ON "SitReport"("sitId", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "SitReport_submittedById_idx" ON "SitReport"("submittedById")`,
  `CREATE INDEX IF NOT EXISTS "SitReport_submittedToId_idx" ON "SitReport"("submittedToId")`,
  `DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SitReport_sitId_fkey') THEN
      ALTER TABLE "SitReport" ADD CONSTRAINT "SitReport_sitId_fkey"
        FOREIGN KEY ("sitId") REFERENCES "Sit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
  END $$`,
  `CREATE TABLE IF NOT EXISTS "SitNotification" (
    "id" TEXT NOT NULL,
    "sitId" TEXT NOT NULL,
    "sitNumber" TEXT NOT NULL,
    "recipientUserId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SitNotification_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "SitNotification_recipientUserId_isRead_createdAt_idx" ON "SitNotification"("recipientUserId", "isRead", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "SitNotification_sitId_idx" ON "SitNotification"("sitId")`,
  `CREATE TABLE IF NOT EXISTS "SitFirEntryLink" (
    "id" TEXT NOT NULL,
    "sitId" TEXT NOT NULL,
    "sourceFirId" TEXT,
    "targetFirId" TEXT NOT NULL,
    "entryType" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "entryTitle" TEXT,
    "entrySnippet" TEXT,
    "createdById" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SitFirEntryLink_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "SitFirEntryLink_entryType_entryId_targetFirId_key" ON "SitFirEntryLink"("entryType", "entryId", "targetFirId")`,
  `CREATE INDEX IF NOT EXISTS "SitFirEntryLink_targetFirId_entryType_idx" ON "SitFirEntryLink"("targetFirId", "entryType")`,
  `CREATE INDEX IF NOT EXISTS "SitFirEntryLink_sourceFirId_entryType_idx" ON "SitFirEntryLink"("sourceFirId", "entryType")`,
  `CREATE INDEX IF NOT EXISTS "SitFirEntryLink_sitId_idx" ON "SitFirEntryLink"("sitId")`,
  `CREATE TABLE IF NOT EXISTS "SitCounter" (
    "periodKey" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "SitCounter_pkey" PRIMARY KEY ("periodKey")
  )`,
];

let ensured: Promise<void> | null = null;

export function ensureSitTables(): Promise<void> {
  if (!ensured) {
    ensured = (async () => {
      const { prisma } = await import('@/lib/prisma');
      for (const statement of SIT_SCHEMA_STATEMENTS) {
        await prisma.$executeRawUnsafe(statement);
      }
    })().catch((error) => {
      ensured = null;
      throw error;
    });
  }
  return ensured;
}
