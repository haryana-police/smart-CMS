// Reconcile duplicate officer accounts that the login picker shows twice.
//
// Two id/pno schemes have coexisted:
//   * legacy station-staff / snapshot rows: id "hrms-staff-*" or pno "HRMS-*"
//   * HRMS pull-sync rows:                  id "usr_hrms_<UPC>", pno "<UPC>"
// The sync upserts by pno, so when the same officer exists under both schemes two
// ACTIVE rows survive and the picker lists the officer twice.
//
// This script re-points case references to the canonical sync row and marks the
// legacy duplicate INACTIVE. It NEVER deletes a user.
//
//   npm run db:reconcile-users             # dry run, prints the plan only
//   npm run db:reconcile-users -- --apply  # perform the merge
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";

loadEnv(process.cwd());

const apply = process.argv.includes("--apply");
const prisma = new PrismaClient();

const norm = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");

function isLegacy(row) {
  return (
    row.id.startsWith("hrms-staff-") ||
    row.id.startsWith("hrms_") ||
    row.id.startsWith("usr_hrms_per_") ||
    row.pno.toUpperCase().startsWith("HRMS-")
  );
}

function isCanonical(row) {
  return row.id.startsWith("usr_hrms_") && !row.id.startsWith("usr_hrms_per_") && !row.pno.toUpperCase().startsWith("HRMS-");
}

async function repointFirs(from, to) {
  const rows = await prisma.$queryRaw`
    SELECT id, payload FROM "FirRecord"
     WHERE payload->>'assignedIoId' = ${from.id}
        OR payload->>'investigatingOfficerId' = ${from.id}
        OR payload->>'ioId' = ${from.id}`;

  for (const row of rows) {
    const p = row.payload || {};
    const next = JSON.parse(
      JSON.stringify({
        ...p,
        assignedIoId: to.id,
        assignedIoPno: to.pno,
        assignedIoName: to.fullName,
        assignedIoRank: to.rank,
        assignedIoBeltNumber: to.pno,
        assignedIoPhone: to.mobileNumber || null,
        investigatingOfficerId: to.id,
        investigatingOfficerName: `${to.rank || "IO"} ${to.fullName}`.trim(),
        ioId: to.id,
        ioName: to.fullName,
        ioPno: to.pno,
      }),
    );
    if (apply) {
      await prisma.firRecord.update({ where: { id: row.id }, data: { payload: next } });
    }
  }
  return rows.length;
}

async function repointComplaints(from, to) {
  const rows = await prisma.$queryRaw`
    SELECT id, payload FROM "ComplaintRecord"
     WHERE payload->>'assignedEoId' = ${from.id}
        OR payload->>'currentComplaintOwnerId' = ${from.id}`;

  for (const row of rows) {
    const p = row.payload || {};
    const next = JSON.parse(
      JSON.stringify({
        ...p,
        assignedEoId: to.id,
        assignedEoPno: to.pno,
        assignedEoName: to.fullName,
        assignedEoRank: to.rank,
        assignedEoBeltNumber: to.pno,
        assignedEoPhone: to.mobileNumber || null,
        currentComplaintOwnerId: to.id,
      }),
    );
    if (apply) {
      await prisma.complaintRecord.update({ where: { id: row.id }, data: { payload: next } });
    }
  }
  return rows.length;
}

try {
  const users = await prisma.user.findMany({
    select: { id: true, pno: true, fullName: true, rank: true, role: true, status: true, unitId: true, mobileNumber: true },
  });

  const active = users.filter((u) => u.status === "ACTIVE");
  const groups = new Map();
  for (const u of active) {
    const key = `${norm(u.fullName)}|${norm(u.rank)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(u);
  }

  const plan = [];
  const skipped = [];

  for (const [key, rows] of groups) {
    if (rows.length < 2) continue;
    const canonicalRows = rows.filter(isCanonical);
    const legacyRows = rows.filter(isLegacy);

    if (canonicalRows.length !== 1 || legacyRows.length === 0) {
      skipped.push({ key, rows: rows.map((r) => `${r.pno}(${r.id})`) });
      continue;
    }

    const canonical = canonicalRows[0];
    for (const legacy of legacyRows) {
      if (legacy.id === canonical.id) continue;
      plan.push({ canonical, legacy });
    }
  }

  console.log(`[reconcile] mode=${apply ? "APPLY" : "DRY-RUN"}`);
  console.log(`[reconcile] duplicate groups to merge: ${plan.length}`);

  for (const { canonical, legacy } of plan) {
    const firs = await repointFirs(legacy, canonical);
    const complaints = await repointComplaints(legacy, canonical);
    console.log(
      `  ${legacy.fullName} | keep ${canonical.pno} (${canonical.id}) | retire ${legacy.pno} (${legacy.id}) | refs moved: FIR=${firs}, complaints=${complaints}`,
    );
    if (apply) {
      await prisma.user.update({
        where: { id: legacy.id },
        data: { status: "INACTIVE" },
      });
    }
  }

  if (skipped.length) {
    console.log(`[reconcile] left untouched (either genuinely different officers or no clear canonical row): ${skipped.length}`);
    for (const s of skipped.slice(0, 10)) console.log(`  ${s.key} -> ${s.rows.join(", ")}`);
  }

  if (!apply) console.log("[reconcile] dry run only — re-run with --apply to merge.");
} finally {
  await prisma.$disconnect();
}
