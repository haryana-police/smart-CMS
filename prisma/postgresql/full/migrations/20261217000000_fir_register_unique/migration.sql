-- One physical register row per station/series: a second FIR row carrying the
-- same district, police station, registration year and number is rejected by the
-- database even if an import script or a manual edit bypasses the app guard.
-- Station spellings ("PS Chandni Bagh Panipat" vs a legacy p_s code) still need
-- the application-level fingerprint check, because they are different strings.
CREATE UNIQUE INDEX IF NOT EXISTS "FirRecord_register_identity_key"
  ON "FirRecord" ("district", "policeStation", "registrationYear", "registrationNumber");
