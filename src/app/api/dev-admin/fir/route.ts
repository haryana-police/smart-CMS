import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/serverSession";
import { isDeveloperAdmin } from "@/lib/developerAdmin";
import { isRecordCreator } from "@/lib/recordOwnership";
import { stationFingerprint } from "@/lib/firDuplicates";

export const runtime = "nodejs";

const BACKUP_DIR = path.join(process.cwd(), "prisma", "backup", "dev-admin", "FirRecord");

async function backup(id: string) {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
    `SELECT * FROM "FirRecord" WHERE id = $1 LIMIT 1`,
    id
  );
  if (!rows.length) return null;
  const file = path.join(BACKUP_DIR, `${id.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`);
  // `position` is a BigInt column; JSON.stringify needs it as a string.
  await fs.writeFile(
    file,
    JSON.stringify({ at: Date.now(), row: rows[0] }, (_key, value) =>
      typeof value === "bigint" ? value.toString() : value
    ),
    "utf8"
  );
  return file;
}

/** Next free FIR number in the given station/year series (same format as the register). */
async function nextFreeFirNumber(year: number, station: string, excludeId: string): Promise<string> {
  const rows = await prisma.$queryRawUnsafe<{ id: string; number: string; station: string }[]>(
    `SELECT id, payload->>'firNumber' AS number, payload->>'policeStation' AS station
       FROM "FirRecord"
      WHERE payload->>'firYear' = $1 OR payload->>'firNumber' LIKE $2`,
    String(year),
    `%/${year}`
  );
  const fingerprint = stationFingerprint(station);
  let max = 0;
  for (const row of rows) {
    if (row.id === excludeId) continue;
    if (stationFingerprint(row.station) !== fingerprint) continue;
    const match = String(row.number || "").match(/\/(\d+)\/\d{4}$/);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `FIR/${String(max + 1).padStart(4, "0")}/${year}`;
}

/** Find a duplicate FIR number in the same station register (payload level). */
async function findNumberConflict(opts: { id: string; year: number; number: string; station: string }): Promise<string | null> {
  const rows = await prisma.$queryRawUnsafe<{ id: string; number: string; station: string }[]>(
    `SELECT id, payload->>'firNumber' AS number, payload->>'policeStation' AS station
       FROM "FirRecord"
      WHERE id <> $1 AND payload->>'firYear' = $2 AND payload->>'firNumber' = $3`,
    opts.id,
    String(opts.year),
    opts.number
  );
  const fingerprint = stationFingerprint(opts.station);
  const conflict = rows.find((row) => stationFingerprint(row.station) === fingerprint);
  return conflict ? conflict.id : null;
}

export async function POST(req: Request) {
  const user = await sessionUser(req);

  let body: { id?: string; patch?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const id = String(body.id || "");
  const patch = body.patch;
  if (!id || !patch || typeof patch !== "object") {
    return NextResponse.json({ error: "id and patch are required." }, { status: 400 });
  }

  const rows = await prisma.$queryRawUnsafe<{ payload: Record<string, unknown>; generated?: never }[]>(
    `SELECT payload FROM "FirRecord" WHERE id = $1 LIMIT 1`,
    id
  );
  if (!rows.length) return NextResponse.json({ error: "FIR not found." }, { status: 404 });

  const before = (rows[0].payload || {}) as Record<string, unknown>;
  const developerEdit = isDeveloperAdmin(user);
  if (!developerEdit && !isRecordCreator(user, before)) {
    return NextResponse.json(
      { error: "Only the officer who entered this FIR (or Developer Admin) can edit it." },
      { status: 403 }
    );
  }
  if (!developerEdit && before.createdById && String(before.createdById) !== String(user?.id)) {
    return NextResponse.json({ error: "Only the officer who entered this FIR can edit it." }, { status: 403 });
  }

  const next: Record<string, unknown> = { ...before, ...patch, id };
  // The FIR year must follow the registration date. A year change moves the case
  // to the new year's station series (next free number) unless the caller picked
  // a valid number for that year.
  const beforeYear = Number(before.firYear) || Number(String(before.firDate || "").slice(0, 4)) || NaN;
  let nextYear = Number(next.firYear) || beforeYear;
  if (typeof patch.firDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(patch.firDate)) {
    const dateYear = Number(patch.firDate.slice(0, 4));
    if (Number.isFinite(dateYear)) {
      next.firYear = dateYear;
      nextYear = dateYear;
    }
  }
  const beforeNumber = String(before.firNumber || "");
  const yearChanged = Number.isFinite(beforeYear) && nextYear !== beforeYear;
  const numberChanged = typeof patch.firNumber === "string" && patch.firNumber !== beforeNumber;
  let nextNumber = String(next.firNumber || beforeNumber);
  if (yearChanged) {
    const claimedYear = Number(nextNumber.match(/\/(\d{4})$/)?.[1] || NaN);
    if (!numberChanged || claimedYear !== nextYear) {
      nextNumber = await nextFreeFirNumber(nextYear, String(next.policeStation || before.policeStation || ""), id);
      next.firNumber = nextNumber;
    }
  }
  const stationForCheck = String(next.policeStation || before.policeStation || "");
  if (yearChanged || numberChanged || typeof patch.policeStation === "string") {
    const conflict = await findNumberConflict({ id, year: nextYear, number: nextNumber, station: stationForCheck });
    if (conflict) {
      return NextResponse.json(
        { error: `${nextNumber} already exists in this station/year (${conflict}). Choose a free number.` },
        { status: 409 }
      );
    }
  }
  next["persistenceVersion"] = Number(before.persistenceVersion || 0) + 1;
  next["updatedAt"] = new Date().toISOString();
  const trail = Array.isArray(before["auditTrail"]) ? (before["auditTrail"] as unknown[]) : [];
  next["auditTrail"] = [
    ...trail,
    {
      id: `audit_${developerEdit ? "dev_admin" : "creator"}_${Date.now()}`,
      firId: id,
      timestamp: next["updatedAt"],
      action: developerEdit ? "DEV_ADMIN_EDIT" : "CREATOR_EDIT",
      officerName: user?.name || "Developer Admin",
      role: developerEdit ? "SUPER_ADMIN" : user?.role,
      details: `${developerEdit ? "Developer Admin" : "FIR creator"} updated: ${Object.keys(patch).join(", ")}`,
    },
  ];

  // 24-hour backup + audit log line (same as delete; creator edits included).
  await backup(id);
  await fs.appendFile(
    path.join(process.cwd(), "prisma", "backup", "dev-admin", "audit.log"),
    JSON.stringify({
      at: new Date().toISOString(),
      action: developerEdit ? "edit-fir" : "creator-edit-fir",
      id,
      fields: Object.keys(patch),
      by: user?.id,
    }) + "\n",
    "utf8"
  );

  // Reporting columns may be GENERATED ALWAYS on the restored schema; only
  // write the writable ones so the edit never fails with Postgres 428C9.
  try {
    const columns = await prisma.$queryRawUnsafe<{ column_name: string; is_generated: string }[]>(
      `SELECT column_name, is_generated FROM information_schema.columns
        WHERE table_name = 'FirRecord'
          AND column_name IN ('registrationNumber','registrationDate','registrationYear','status')`
    );
    const generated = new Set(columns.filter((column) => column.is_generated === "ALWAYS").map((column) => column.column_name));
    const sets: string[] = [`payload = $1::jsonb`];
    const values: unknown[] = [JSON.stringify(next)];
    const add = (column: string, value: unknown) => {
      if (generated.has(column) || value === undefined || value === null) return;
      values.push(value);
      sets.push(`"${column}" = $${values.length}`);
    };
    add("registrationNumber", typeof next["firNumber"] === "string" ? next["firNumber"] : null);
    add("registrationDate", typeof next["firDate"] === "string" ? next["firDate"] : null);
    add("registrationYear", next["firYear"] !== undefined ? String(next["firYear"]) : null);
    add("status", typeof next["status"] === "string" ? next["status"] : null);
    values.push(id);
    await prisma.$executeRawUnsafe(
      `UPDATE "FirRecord" SET ${sets.join(", ")} WHERE id = $${values.length}`,
      ...values
    );
  } catch (error) {
    console.error("FIR edit persisted payload but column update failed:", error);
  }

  // Keep the linked complaint's FIR number chip in sync after a re-number.
  if (nextNumber !== beforeNumber && typeof next.sourceComplaintId === "string" && next.sourceComplaintId) {
    await prisma.$executeRawUnsafe(
      `UPDATE "ComplaintRecord" SET payload = jsonb_set(payload, '{firNumber}', to_jsonb($1::text))
        WHERE id = $2 AND payload->>'firNumber' = $3`,
      nextNumber,
      next.sourceComplaintId,
      beforeNumber
    ).catch(() => undefined);
  }

  return NextResponse.json({ ok: true, fir: next });
}

export async function DELETE(req: Request) {
  const user = await sessionUser(req);
  if (!isDeveloperAdmin(user)) {
    return NextResponse.json({ error: "Developer Admin only." }, { status: 403 });
  }
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });

  const file = await backup(id);
  if (!file) return NextResponse.json({ error: "FIR not found." }, { status: 404 });

  await prisma.$executeRawUnsafe(`DELETE FROM "FirRecord" WHERE id = $1`, id);
  await fs.appendFile(
    path.join(process.cwd(), "prisma", "backup", "dev-admin", "audit.log"),
    JSON.stringify({ at: new Date().toISOString(), action: "delete-fir", id, by: user?.id }) + "\n",
    "utf8"
  );
  return NextResponse.json({ ok: true, restoreWindowHours: 24 });
}
