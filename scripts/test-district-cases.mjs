// Test District case fixtures: 2 FIRs + 2 complaints for each test SHO
// station, so the demo accounts have something to open, assign and request
// cyber cell data for. Used by scripts/seed-test-district.mjs and prisma/seed.mjs.
import { PrismaClient } from "@prisma/client";

const DISTRICT = "Test District";
const STATIONS = [
  { id: "unit-test-ps-1", name: "Test Police Station 1", firBase: 9000, complaintBase: 1000, ioId: "TEST-IO-101", ioName: "Test IO 1 (PS 1)" },
  { id: "unit-test-ps-2", name: "Test Police Station 2", firBase: 9100, complaintBase: 1100, ioId: "TEST-IO-201", ioName: "Test IO 1 (PS 2)" },
];

const FIR_IDS = STATIONS.flatMap((station) => [1, 2].map((n) => `test-fir-ps${station.id.slice(-1)}-${n}`));
const COMPLAINT_IDS = STATIONS.flatMap((station) => [1, 2].map((n) => `test-complaint-ps${station.id.slice(-1)}-${n}`));

function firPayload(station, n) {
  const number = station.firBase + n;
  return {
    id: `test-fir-ps${station.id.slice(-1)}-${n}`,
    firNumber: `FIR/${String(number).padStart(4, "0")}/2026`,
    firYear: 2026,
    firDate: "2026-12-10",
    status: "UNDER_INVESTIGATION",
    trackingState: "PART_A_FRESH",
    policeStation: station.name,
    district: DISTRICT,
    complainantName: `Test Complainant ${n} (${station.name})`,
    complainantAddress: `House ${n}, Test Colony, ${DISTRICT}`,
    incidentDate: "2026-12-09",
    incidentTime: "18:30",
    incidentPlace: `Test Market, ${station.name}`,
    actsAndSections: n === 1 ? "318(4), 316(2) BNS" : "420 IPC, 66 IT Act",
    firContentText: `Test FIR ${number} for the cyber cell request workflow at ${station.name}.`,
    briefFacts: `Test FIR ${number} created by the Test District seed.`,
    assignedIoId: station.ioId,
    assignedIoName: station.ioName,
    accusedList: [{ id: `test-accused-${number}`, name: `Test Accused ${n}` }],
    documents: [],
    caseDiaries: [],
    timeline: [],
    auditTrail: [],
    createdAt: "2026-12-10T10:00:00.000Z",
  };
}

function complaintPayload(station, n) {
  const number = station.complaintBase + n;
  return {
    id: `test-complaint-ps${station.id.slice(-1)}-${n}`,
    complaintNumber: `TEST/COMP/${number}/2026`,
    policeStation: station.name,
    district: DISTRICT,
    status: "PENDING",
    category: "CYBER_CRIME",
    categoryDisplay: "Cyber Crime",
    priority: "MEDIUM",
    incidentDate: "2026-12-09",
    incidentDetails: `Test complaint ${number} for the cyber cell request workflow at ${station.name}.`,
    complainantName: `Test Complainant ${n} (${station.name})`,
    complainantMobile: "9999999999",
    complainantAddress: `House ${n}, Test Colony, ${DISTRICT}`,
    accusedList: [],
    documents: [],
    timeline: [],
    auditTrail: [],
    createdAt: "2026-12-10T10:00:00.000Z",
    updatedAt: "2026-12-10T10:00:00.000Z",
  };
}

async function writableColumns(prisma, table) {
  const rows = await prisma.$queryRaw`
    SELECT column_name FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = ${table} AND is_generated = 'NEVER'`;
  return new Set(rows.map((row) => row.column_name));
}

function columnsFromFirPayload(payload) {
  const firNumber = String(payload.firNumber || "").trim();
  const yearMatch = firNumber.match(/\/(\d{4})$/);
  return {
    district: String(payload.district || "").trim().toUpperCase() || null,
    policeStation: String(payload.policeStation || "").trim() || null,
    registrationNumber: firNumber || null,
    registrationDate: String(payload.firDate || "").slice(0, 10) || null,
    registrationYear: String(payload.firYear || (yearMatch ? yearMatch[1] : "")).trim() || null,
    status: String(payload.status || "").trim() || null,
  };
}

function columnsFromComplaintPayload(payload) {
  const number = String(payload.complaintNumber || "").trim();
  const yearMatch = number.match(/\/(\d{4})$/);
  return {
    district: String(payload.district || "").trim().toUpperCase() || null,
    policeStation: String(payload.policeStation || "").trim() || null,
    registrationNumber: number || null,
    registrationDate: String(payload.createdAt || payload.incidentDate || "").slice(0, 10) || null,
    registrationYear: yearMatch ? yearMatch[1] : null,
    status: String(payload.status || "").trim() || null,
  };
}

export async function seedTestCases(prisma, { remove = false } = {}) {
  const firColumns = await writableColumns(prisma, "FirRecord");
  const complaintColumns = await writableColumns(prisma, "ComplaintRecord");
  if (remove) {
    const firs = await prisma.firRecord.deleteMany({ where: { id: { in: FIR_IDS } } });
    const complaints = await prisma.complaintRecord.deleteMany({ where: { id: { in: COMPLAINT_IDS } } });
    console.log(`[seed-test] removed ${firs.count} test FIRs and ${complaints.count} test complaints.`);
    return;
  }

  let position = 900001;
  for (const station of STATIONS) {
    for (const n of [1, 2]) {
      const payload = firPayload(station, n);
      const columns = columnsFromFirPayload(payload);
      const data = { id: payload.id, position: BigInt(position++), payload };
      for (const [key, value] of Object.entries(columns)) {
        if (firColumns.has(key)) data[key] = value;
      }
      await prisma.firRecord.upsert({
        where: { id: payload.id },
        update: { payload, ...(Object.fromEntries(Object.entries(columns).filter(([key]) => firColumns.has(key)))) },
        create: data,
      });

      const complaint = complaintPayload(station, n);
      const complaintCols = columnsFromComplaintPayload(complaint);
      const writableComplaintCols = Object.fromEntries(Object.entries(complaintCols).filter(([key]) => complaintColumns.has(key)));
      await prisma.complaintRecord.upsert({
        where: { id: complaint.id },
        update: { payload: complaint, ...writableComplaintCols },
        create: {
          id: complaint.id,
          position: BigInt(position++),
          payload: complaint,
          ...writableComplaintCols,
        },
      });
    }
  }
  console.log(`[seed-test] ${FIR_IDS.length} test FIRs and ${COMPLAINT_IDS.length} test complaints ready.`);
}
