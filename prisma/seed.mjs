import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { seedTestCases } from "../scripts/test-district-cases.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const seedDataPath = path.join(__dirname, "seed-data.json");
const storesSeedPath = path.join(__dirname, "fir-complaint-seed.json");

const prisma = new PrismaClient();

function seedLocalRegisters() {
  if (!fs.existsSync(storesSeedPath)) return;
  const parsed = JSON.parse(fs.readFileSync(storesSeedPath, "utf8"));
  const data = parsed.data ?? {};
  const targets = [
    ["firs", "firs-store.json"],
    ["complaints", "complaints-store.json"],
  ];
  for (const [key, fileName] of targets) {
    if (!Array.isArray(data[key])) continue;
    fs.writeFileSync(path.join(__dirname, fileName), JSON.stringify(data[key], null, 2) + "\n", "utf8");
  }
  console.log("[db:seed] FIR/complaint registers seeded from prisma/fir-complaint-seed.json.");
}

async function upsertMany(items, upsertFn) {
  for (const item of items) {
    await upsertFn(item);
  }
}

async function main() {
  if (!fs.existsSync(seedDataPath)) {
    console.warn("[db:seed] No prisma/seed-data.json found. Run `npm run db:export-seed` first.");
    return;
  }

  const raw = fs.readFileSync(seedDataPath, "utf8");
  const parsed = JSON.parse(raw);
  const data = parsed.data ?? {};

  console.log("[db:seed] Seeding database from prisma/seed-data.json...");

  await upsertMany(data.policeUnits ?? [], (item) =>
    prisma.policeUnit.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.users ?? [], (item) =>
    prisma.user.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.complaints ?? [], (item) =>
    prisma.complaint.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.complaintAssignmentHistory ?? [], (item) =>
    prisma.complaintAssignmentHistory.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.enquiryActionLogs ?? [], (item) =>
    prisma.enquiryActionLog.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.complaintEvidences ?? [], (item) =>
    prisma.complaintEvidence.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.enquiryReports ?? [], (item) =>
    prisma.enquiryReport.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.approvalHistory ?? [], (item) =>
    prisma.approvalHistory.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.generalDiaryEntries ?? [], (item) =>
    prisma.generalDiaryEntry.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.auditLogs ?? [], (item) =>
    prisma.auditLog.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.builderTemplates ?? [], (item) =>
    prisma.builderTemplate.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.builderDrafts ?? [], (item) =>
    prisma.builderDraft.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  await upsertMany(data.gdRecords ?? [], (item) =>
    prisma.gDRecord.upsert({
      where: { id: item.id },
      update: item,
      create: item,
    })
  );

  seedLocalRegisters();

  // Dummy "Test District" accounts must never reach a real deployment, so they
  // are opt-in: set CMS_SEED_TEST_ACCOUNTS=true when you actually want them.
  if (process.env.CMS_SEED_TEST_ACCOUNTS === "true") {
    await seedTestDistrictAccounts();
  } else {
    console.log(
      "[db:seed] Test-district accounts skipped (set CMS_SEED_TEST_ACCOUNTS=true to seed them).",
    );
  }

  console.log("[db:seed] Database seeding completed successfully.");
}

async function seedTestDistrictAccounts() {
  await seedTestCases(prisma);
  const units = [
    { id: "unit-test-district", code: "TEST-DIST", name: "District HQ (Test)", type: "DISTRICT", district: "Test District", range: "Karnal Range" },
    { id: "unit-test-ps-1", code: "TEST-PS-1", name: "Test Police Station 1", type: "POLICE_STATION", district: "Test District", range: "Karnal Range" },
    { id: "unit-test-ps-2", code: "TEST-PS-2", name: "Test Police Station 2", type: "POLICE_STATION", district: "Test District", range: "Karnal Range" },
    { id: "unit-test-cyber", code: "TEST-CYBER", name: "PS Cyber Crime (Test)", type: "POLICE_STATION", district: "Test District", range: "Karnal Range" },
  ];
  for (const u of units) {
    await prisma.policeUnit.upsert({ where: { id: u.id }, update: u, create: u });
  }

  const testUsers = [
    { pno: "TEST-SP-01", fullName: "Test SP", role: "SP", rank: "SP", unitId: "unit-test-district" },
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
  for (const u of testUsers) {
    await prisma.user.upsert({
      where: { pno: u.pno },
      update: { fullName: u.fullName, role: u.role, rank: u.rank, unitId: u.unitId, status: "ACTIVE" },
      create: {
        pno: u.pno,
        beltNumber: u.pno,
        fullName: u.fullName,
        role: u.role,
        rank: u.rank,
        unitId: u.unitId,
        status: "ACTIVE",
        passwordHash: "00000000000000000000000000000000:00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000",
      },
    });
  }
}

main()
  .catch((err) => {
    console.error("[db:seed] Seeding failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
