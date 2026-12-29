-- HRMS is the authoritative source for real officer accounts in CMS.
-- Existing rows fall back to HRMS so an upgrade never locks officers out before
-- the first HRMS pull completes; the sync marks stale legacy/manual rows LEGACY
-- and inactive. New manual accounts are written with authSource = MANUAL by the
-- account service and are not login-eligible.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "authSource" TEXT NOT NULL DEFAULT 'HRMS';

-- Preserve the demo/test accounts that the product explicitly keeps available.
UPDATE "User" u
SET "authSource" = 'TEST'
FROM "PoliceUnit" pu
WHERE u."unitId" = pu.id
  AND (
    pu.district ILIKE 'Test District'
    OR u.pno ILIKE 'TEST-%'
    OR u."fullName" ILIKE 'Test %'
    OR pu.name ILIKE '%(Test)%'
  );
