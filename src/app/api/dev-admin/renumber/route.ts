import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/serverSession";
import { isDeveloperAdmin } from "@/lib/developerAdmin";
import { readFirRecords } from "@/services/firRepository";
import { readComplaints } from "@/services/complaintRepository";
import { firYearOf, stationMatches } from "@/lib/firIntegrity";

export const runtime = "nodejs";

const BACKUP_ROOT = path.join(process.cwd(), "prisma", "backup", "dev-admin");

const FIR_PATTERN = /^(ZERO\s+)?FIR\s*\/\s*\d{1,6}\s*\/\s*\d{4}$/i;
const COMPLAINT_PATTERN = /^HAR-[A-Z]{3}-\d{4}-CMP-[A-Z0-9]{2,4}-\d{1,6}$/i;
const normalizeNumber = (value: unknown) =>
  String(value ?? "").trim().replace(/\s+/g, " ").toUpperCase();

type Module = "FIR" | "COMPLAINT";

async function backupRow(
  table: string,
  id: string,
  row: unknown,
  actor?: { id?: string; name?: string; role?: string }
) {
  const dir = path.join(BACKUP_ROOT, "Renumber");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(dir, `${table}-${id.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`),
    JSON.stringify({ at: Date.now(), table, id, row, actor }),
    "utf8"
  );
  await fs.appendFile(
    path.join(BACKUP_ROOT, "audit.log"),
    JSON.stringify({
      at: new Date().toISOString(),
      action: "renumber-record",
      table,
      id,
      byUserId: actor?.id || null,
      byName: actor?.name || null,
      byRole: actor?.role || null,
    }) + "\n",
    "utf8"
  );
}

type SessionActor = Awaited<ReturnType<typeof sessionUser>>;

function canActorRenumberFir(
  user: SessionActor,
  firStation?: string | null,
  firDistrict?: string | null
): boolean {
  if (!user) return false;
  if (isDeveloperAdmin(user)) return true;
  if (user.role === "SHO" || user.id === "usr_sho_1") {
    return stationMatches(
      user.stationName ?? undefined,
      user.district ?? undefined,
      firStation ?? undefined,
      firDistrict ?? undefined
    );
  }
  return false;
}

/**
 * Developer Admin: preview or apply a FIR / complaint number change.
 *
 * GET  ?module=FIR|COMPLAINT&id=…&proposed=…  → before/after preview, conflicts, warnings.
 * POST {module, id, proposed, expectedOld, confirm:true} → applies the change.
 *
 * The register identity columns are generated from the payload in PostgreSQL, so
 * only the payload's number is rewritten here; the unique register index still
 * rejects a duplicate number and the action is backed up for 24 hours.
 */
async function previewChange(module: Module, id: string, proposed: string) {
  if (module === "FIR") {
    const firs = await readFirRecords();
    const record = firs.find(fir => fir.id === id);
    if (!record) return { status: 404 as const, error: "FIR not found." };
    const after = normalizeNumber(proposed);
    if (!FIR_PATTERN.test(after)) {
      return { status: 400 as const, error: "Use the register format FIR/<sequence>/<year>." };
    }
    const year = Number(after.split("/").at(-1));
    if (year !== firYearOf(record)) {
      return {
        status: 400 as const,
        error: `The new number says ${year}, but this FIR is registered in ${firYearOf(record)}.`,
      };
    }
    const conflicts = firs
      .filter(
        fir =>
          fir.id !== id &&
          firYearOf(fir) === year &&
          stationMatches(record.policeStation, record.district, fir.policeStation, fir.district) &&
          normalizeNumber(fir.firNumber) === after
      )
      .map(fir => ({ id: fir.id, number: fir.firNumber, station: fir.policeStation }));
    return {
      status: 200 as const,
      preview: {
        module,
        id,
        before: record.firNumber,
        after,
        conflicts,
        warnings: conflicts.length
          ? ["This number is already used in the same station/district/year."]
          : [],
      },
    };
  }

  const complaints = await readComplaints();
  const record = complaints.find(complaint => complaint.id === id);
  if (!record) return { status: 404 as const, error: "Complaint not found." };
  const after = normalizeNumber(proposed);
  if (!COMPLAINT_PATTERN.test(after)) {
    return {
      status: 400 as const,
      error: "Use the register format HAR-<DISTRICT>-<year>-CMP-<STATION>-<sequence>.",
    };
  }
  const year = Number(after.split("-")[2]);
  const registeredYear = new Date(record.createdAt).getFullYear();
  if (year !== registeredYear) {
    return {
      status: 400 as const,
      error: `The new number says ${year}, but this complaint is registered in ${registeredYear}.`,
    };
  }
  const conflicts = complaints
    .filter(
      complaint =>
        complaint.id !== id &&
        complaint.policeStation === record.policeStation &&
        complaint.district === record.district &&
        normalizeNumber(complaint.complaintNumber) === after
    )
    .map(complaint => ({
      id: complaint.id,
      number: complaint.complaintNumber,
      station: complaint.policeStation,
    }));
  return {
    status: 200 as const,
    preview: {
      module,
      id,
      before: record.complaintNumber,
      after,
      conflicts,
      warnings: conflicts.length
        ? ["This number is already used in the same station/district/year."]
        : [],
    },
  };
}

export async function GET(req: Request) {
  const user = await sessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Login required." }, { status: 401 });
  }
  const params = new URL(req.url).searchParams;
  const module = String(params.get("module") || "").toUpperCase() as Module;
  const id = params.get("id") || "";
  const proposed = params.get("proposed") || "";
  if (!["FIR", "COMPLAINT"].includes(module) || !id || !proposed) {
    return NextResponse.json({ error: "module, id and proposed are required." }, { status: 400 });
  }
  const isDev = isDeveloperAdmin(user);
  const isSho = user.role === "SHO" || user.id === "usr_sho_1";
  if (!isDev && !(module === "FIR" && isSho)) {
    return NextResponse.json(
      { error: "Only Developer Admin or the Police Station SHO can re-number this record." },
      { status: 403 }
    );
  }
  if (!isDev && module === "FIR") {
    const firs = await readFirRecords();
    const record = firs.find(fir => fir.id === id);
    if (!record) return NextResponse.json({ error: "FIR not found." }, { status: 404 });
    if (!canActorRenumberFir(user, record.policeStation, record.district)) {
      return NextResponse.json(
        { error: "SHO can only re-number FIRs belonging to their own police station." },
        { status: 403 }
      );
    }
  }
  const result = await previewChange(module, id, proposed);
  if (result.status !== 200) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result.preview);
}

export async function POST(req: Request) {
  const user = await sessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Login required." }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const module = String(body?.module || "").toUpperCase() as Module;
  const id = typeof body?.id === "string" ? body.id : "";
  const proposed = typeof body?.proposed === "string" ? body.proposed : "";
  const expectedOld = typeof body?.expectedOld === "string" ? body.expectedOld : "";
  if (!["FIR", "COMPLAINT"].includes(module) || !id || !proposed) {
    return NextResponse.json({ error: "module, id and proposed are required." }, { status: 400 });
  }
  const isDev = isDeveloperAdmin(user);
  const isSho = user.role === "SHO" || user.id === "usr_sho_1";
  if (!isDev && !(module === "FIR" && isSho)) {
    return NextResponse.json(
      { error: "Only Developer Admin or the Police Station SHO can re-number this record." },
      { status: 403 }
    );
  }
  if (!isDev && module === "FIR") {
    const firs = await readFirRecords();
    const record = firs.find(fir => fir.id === id);
    if (!record) return NextResponse.json({ error: "FIR not found." }, { status: 404 });
    if (!canActorRenumberFir(user, record.policeStation, record.district)) {
      return NextResponse.json(
        { error: "SHO can only re-number FIRs belonging to their own police station." },
        { status: 403 }
      );
    }
  }
  if (body?.confirm !== true) {
    return NextResponse.json(
      { error: "Preview the change and confirm it explicitly before re-numbering." },
      { status: 400 }
    );
  }

  const result = await previewChange(module, id, proposed);
  if (result.status !== 200) return NextResponse.json({ error: result.error }, { status: result.status });
  const preview = result.preview;
  if (expectedOld && normalizeNumber(expectedOld) !== normalizeNumber(preview.before)) {
    return NextResponse.json(
      { error: `The record changed (now ${preview.before}). Refresh and preview again.` },
      { status: 409 }
    );
  }
  if (preview.conflicts.length) {
    return NextResponse.json(
      { error: "This number is already used in the same register.", conflicts: preview.conflicts },
      { status: 409 }
    );
  }

  try {
    const table = module === "FIR" ? "FirRecord" : "ComplaintRecord";
    const column = module === "FIR" ? "firNumber" : "complaintNumber";
    const rows = await prisma.$queryRawUnsafe<{ payload: Record<string, unknown> }[]>(
      `SELECT payload FROM "${table}" WHERE id = $1 LIMIT 1`,
      id
    );
    if (!rows.length) return NextResponse.json({ error: "Record not found." }, { status: 404 });
    if (normalizeNumber(rows[0].payload[column]) !== normalizeNumber(preview.before)) {
      return NextResponse.json(
        { error: `The record changed (now ${rows[0].payload[column]}). Refresh and preview again.` },
        { status: 409 }
      );
    }

    await backupRow(table, id, rows[0].payload, {
      id: user.id,
      name: user.name,
      role: user.role,
    });
    const next = { ...rows[0].payload, [column]: preview.after };
    await prisma.$executeRawUnsafe(
      `UPDATE "${table}" SET payload = $1::jsonb WHERE id = $2`,
      JSON.stringify(next),
      id
    );

    // Keep the linked register in step with the corrected number.
    let linked = 0;
    if (module === "FIR") {
      linked = await prisma.$executeRawUnsafe(
        `UPDATE "ComplaintRecord" SET payload = jsonb_set(payload, '{firNumber}', to_jsonb($1::text)) WHERE payload->>'firNumber' = $2`,
        preview.after,
        preview.before
      );
    } else {
      linked = await prisma.$executeRawUnsafe(
        `UPDATE "FirRecord" SET payload = jsonb_set(payload, '{sourceComplaintNumber}', to_jsonb($1::text)) WHERE payload->>'sourceComplaintNumber' = $2`,
        preview.after,
        preview.before
      );
    }

    return NextResponse.json({
      ok: true,
      before: preview.before,
      after: preview.after,
      linked,
      restoreWindowHours: 24,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Re-numbering failed.";
    const duplicate = /unique|duplicate|23505/i.test(message);
    return NextResponse.json(
      { error: duplicate ? "This number is already used in the same register." : message },
      { status: duplicate ? 409 : 500 }
    );
  }
}
