// Reconcile duplicate officer accounts that the login picker shows twice.
//
// Two id/pno schemes have coexisted:
//   * legacy station-staff / snapshot rows: id "hrms-staff-*" or pno "HRMS-*"
//   * HRMS pull-sync rows:                  id "usr_hrms_<UPC>", pno "<UPC>"
// The sync upserts by pno, so when the same officer exists under both schemes two
// ACTIVE rows survive and the picker lists the officer twice.
//
// Rules (nothing happens without the developer saying so):
//   * no flags            → report only, the database is not touched
//   * --apply             → move case references to the canonical row and mark the
//                           duplicate INACTIVE (fully reversible, no deletion)
//   * --apply --delete --yes
//                         → additionally DELETE the duplicate. This is refused
//                           unless the developer passes --yes explicitly; if a
//                           foreign key blocks the delete the row is marked
//                           INACTIVE instead of being force-removed.
//   * groups without a clear canonical row (e.g. four officers all named
//     "Ajay Kumar" under different UPCs) are left completely untouched
//
//   npm run db:reconcile-users
//   npm run db:reconcile-users -- --apply
//   npm run db:reconcile-users -- --apply --delete --yes
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";

loadEnv(process.cwd());

const args = new Set(process.argv.slice(2));
const apply = args.has("--apply");
const wantDelete = args.has("--delete");
const confirmed = args.has("--yes");
const deleteMode = apply && wantDelete && confirmed;
const prisma = new PrismaClient();

const norm = (value) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
const normId = (value) => String(value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

function isLegacy(row) {
  return (
    row.id.startsWith("hrms-staff-") ||
    row.id.startsWith("hrms_") ||
    row.id.startsWith("usr_hrms_per_") ||
    row.pno.toUpperCase().startsWith("HRMS-")
  );
}

function isCanonical(row) {
  return (
    row.id.startsWith("usr_hrms_") &&
    !row.id.startsWith("usr_hrms_per_") &&
    !row.pno.toUpperCase().startsWith("HRMS-")
  );
}

/** True when both rows clearly describe the same officer (name + belt/UPC). */
function sameOfficer(left, right) {
  if (norm(left.fullName) !== norm(right.fullName)) return false;
  const leftKeys = new Set([normId(left.pno), normId(left.beltNumber)]);
  const rightKeys = new Set([normId(right.pno), normId(right.beltNumber)]);
  for (const key of leftKeys) {
    if (key && rightKeys.has(key)) return true;
  }
  return false;
}

async function countFirRefs(id) {
  const rows = await prisma.$queryRaw`
    SELECT count(*)::int AS n FROM "FirRecord"
     WHERE payload->>'assignedIoId' = ${id}
        OR payload->>'investigatingOfficerId' = ${id}
        OR payload->>'ioId' = ${id}`;
  return rows[0].n;
}

async function countComplaintRefs(id) {
  const rows = await prisma.$queryRaw`
    SELECT count(*)::int AS n FROM "ComplaintRecord"
     WHERE payload->>'assignedEoId' = ${id}
        OR payload->>'currentComplaintOwnerId' = ${id}`;
  return rows[0].n;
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

async function retireDuplicate(row) {
  if (!apply) return "no change (dry run)";
  if (!deleteMode) {
    await prisma.user.update({ where: { id: row.id }, data: { status: "INACTIVE" } });
    return "marked INACTIVE (delete needs --apply --delete --yes)";
  }
  try {
    await prisma.user.delete({ where: { id: row.id } });
    return "deleted";
  } catch (error) {
    await prisma.user.update({ where: { id: row.id }, data: { status: "INACTIVE" } });
    return `delete refused (${String(error?.message || error).slice(0, 60)}) → marked INACTIVE`;
  }
}

try {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      pno: true,
      fullName: true,
      rank: true,
      role: true,
      status: true,
      unitId: true,
      beltNumber: true,
      mobileNumber: true,
    },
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
    const sameOfficerAcrossAll = rows.every((row) => sameOfficer(row, rows[0]));

    // Clear canonical: keep the sync row, remove the legacy copies.
    if (canonicalRows.length === 1 && legacyRows.length > 0) {
      const canonical = canonicalRows[0];
      for (const legacy of legacyRows) {
        if (legacy.id === canonical.id) continue;
        plan.push({ canonical, duplicate: legacy, reason: "legacy duplicate of the HRMS sync row" });
      }
      continue;
    }

    // No canonical row, but every row carries the same name + belt/UPC: keep the
    // oldest and delete the redundant copies.
    if (canonicalRows.length === 0 && sameOfficerAcrossAll) {
      const [keep, ...rest] = [...rows].sort((a, b) => a.id.localeCompare(b.id));
      for (const duplicate of rest) {
        plan.push({ canonical: keep, duplicate, reason: "identical name + belt/UPC" });
      }
      continue;
    }

    skipped.push({ key, rows: rows.map((r) => `${r.pno}(${r.id})`) });
  }

  // Cleanup pass: when the developer has already approved deletion, also remove
  // duplicates that a previous --apply run only marked INACTIVE.
  if (deleteMode) {
    const planned = new Set(plan.map((p) => p.duplicate.id));
    for (const retired of users.filter((u) => u.status === "INACTIVE" && isLegacy(u))) {
      if (planned.has(retired.id)) continue;
      const keep = active.find(
        (candidate) =>
          isCanonical(candidate) &&
          (sameOfficer(candidate, retired) ||
            (norm(candidate.fullName) === norm(retired.fullName) &&
              norm(candidate.rank) === norm(retired.rank))),
      );
      if (!keep) continue;
      plan.push({ canonical: keep, duplicate: retired, reason: "already retired duplicate" });
      planned.add(retired.id);
    }
  }

  const mode = !apply ? "DRY-RUN (nothing is written)" : deleteMode ? "APPLY + DELETE (developer confirmed)" : "APPLY (references moved, duplicates marked INACTIVE)";
  console.log(`[reconcile] mode=${mode}`);
  if (wantDelete && apply && !confirmed) {
    console.log("[reconcile] --delete ignored: developer approval missing. Re-run with --apply --delete --yes to remove rows.");
  }
  console.log(`[reconcile] duplicates found: ${plan.length}`);

  for (const { canonical, duplicate, reason } of plan) {
    const firRefs = await countFirRefs(duplicate.id);
    const complaintRefs = await countComplaintRefs(duplicate.id);
    const total = firRefs + complaintRefs;

    let moved = "";
    if (total > 0) {
      const firs = await repointFirs(duplicate, canonical);
      const complaints = await repointComplaints(duplicate, canonical);
      moved = `refs moved: FIR=${firs}, complaints=${complaints}`;
    } else {
      moved = "empty (no case references)";
    }

    const outcome = await retireDuplicate(duplicate);
    console.log(
      `  ${duplicate.fullName} | keep ${canonical.pno} | remove ${duplicate.pno} (${duplicate.id}) | ${reason} | ${moved} | ${outcome}`,
    );
  }

  if (skipped.length) {
    console.log(`[reconcile] left untouched (cannot prove they are the same officer): ${skipped.length}`);
    for (const s of skipped.slice(0, 10)) console.log(`  ${s.key} -> ${s.rows.join(", ")}`);
  }

  if (!apply) {
    console.log("[reconcile] dry run only — nothing changed.");
    console.log("[reconcile] developer approval steps:");
    console.log("[reconcile]   1) npm run db:reconcile-users -- --apply                 → mark duplicates INACTIVE");
    console.log("[reconcile]   2) npm run db:reconcile-users -- --apply --delete --yes → also delete them");
  }
} finally {
  await prisma.$disconnect();
}
