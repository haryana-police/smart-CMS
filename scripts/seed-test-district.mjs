// Seed (or remove) the dummy "Test District" units and officers used for
// demos and QA. Unlike `npm run db:seed`, this touches ONLY those rows: it does
// not run seedLocalRegisters() and cannot modify real registers.
//
//   npm run db:seed-test            # create/refresh the 3 units + 9 officers
//   npm run db:seed-test -- --delete # remove them again
//
// The officers can be used through the login page's 1-Click picker (they appear
// under the "Test District" tab) and, because the accounts carry a real scrypt
// PIN, also by typing their PNO with the default PIN (1234).
import { randomBytes, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import { seedTestCases } from "./test-district-cases.mjs";

loadEnv(process.cwd());

const remove = process.argv.includes("--delete");
const prisma = new PrismaClient();

const UNITS = [
  { id: "unit-test-district", code: "TEST-DIST", name: "District HQ (Test)", type: "DISTRICT", district: "Test District", range: "Karnal Range" },
  { id: "unit-test-ps-1", code: "TEST-PS-1", name: "Test Police Station 1", type: "POLICE_STATION", district: "Test District", range: "Karnal Range" },
  { id: "unit-test-ps-2", code: "TEST-PS-2", name: "Test Police Station 2", type: "POLICE_STATION", district: "Test District", range: "Karnal Range" },
  { id: "unit-test-cyber", code: "TEST-CYBER", name: "PS Cyber Crime (Test)", type: "POLICE_STATION", district: "Test District", range: "Karnal Range" },
];

const USERS = [
  { pno: "TEST-SP-01", fullName: "Test SP", role: "SP_DISTRICT", rank: "SP", unitId: "unit-test-district" },
  { pno: "TEST-SHO-01", fullName: "Test SHO 1", role: "SHO", rank: "INSPECTOR", unitId: "unit-test-ps-1" },
  { pno: "TEST-SHO-02", fullName: "Test SHO 2", role: "SHO", rank: "INSPECTOR", unitId: "unit-test-ps-2" },
  { pno: "TEST-CYBER-01", fullName: "Test Cyber Cell", role: "SHO", rank: "INSPECTOR", unitId: "unit-test-cyber" },
  { pno: "TEST-IO-101", fullName: "Test IO 1 (PS 1)", role: "ENQUIRY_OFFICER", rank: "SI", unitId: "unit-test-ps-1" },
  { pno: "TEST-IO-102", fullName: "Test IO 2 (PS 1)", role: "ENQUIRY_OFFICER", rank: "ASI", unitId: "unit-test-ps-1" },
  { pno: "TEST-IO-103", fullName: "Test IO 3 (PS 1)", role: "ENQUIRY_OFFICER", rank: "HC", unitId: "unit-test-ps-1" },
  { pno: "TEST-IO-201", fullName: "Test IO 1 (PS 2)", role: "ENQUIRY_OFFICER", rank: "SI", unitId: "unit-test-ps-2" },
  { pno: "TEST-IO-202", fullName: "Test IO 2 (PS 2)", role: "ENQUIRY_OFFICER", rank: "ASI", unitId: "unit-test-ps-2" },
  { pno: "TEST-IO-203", fullName: "Test IO 3 (PS 2)", role: "ENQUIRY_OFFICER", rank: "HC", unitId: "unit-test-ps-2" },
];

function hashPin(pin) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pin, salt, 64).toString("hex")}`;
}

try {
  if (remove) {
    const users = await prisma.user.deleteMany({ where: { pno: { startsWith: "TEST-" } } });
    const units = await prisma.policeUnit.deleteMany({ where: { id: { startsWith: "unit-test-" } } });
    await seedTestCases(prisma, { remove: true });
    console.log(`[seed-test] removed ${users.count} test officers and ${units.count} test units.`);
  } else {
    for (const unit of UNITS) {
      await prisma.policeUnit.upsert({ where: { id: unit.id }, update: unit, create: unit });
    }

    const pin = process.env.CMS_DEFAULT_OFFICER_PIN || "1234";
    for (const user of USERS) {
      await prisma.user.upsert({
        where: { pno: user.pno },
        update: {
          fullName: user.fullName,
          role: user.role,
          rank: user.rank,
          unitId: user.unitId,
          beltNumber: user.pno,
          status: "ACTIVE",
        },
        create: {
          pno: user.pno,
          beltNumber: user.pno,
          fullName: user.fullName,
          role: user.role,
          rank: user.rank,
          unitId: user.unitId,
          status: "ACTIVE",
          passwordHash: hashPin(pin),
        },
      });
    }

    console.log(`[seed-test] ${UNITS.length} units and ${USERS.length} officers ready (PIN: ${pin}).`);
    await seedTestCases(prisma);
    console.log("[seed-test] login page → district tab 'Test District' (or 1-Click picker).");
    console.log("[seed-test] remove them again with: npm run db:seed-test -- --delete");
  }
} finally {
  await prisma.$disconnect();
}
