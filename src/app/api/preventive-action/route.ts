import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/serverSession";
import { isDeveloperAdmin } from "@/lib/developerAdmin";
import type { PreventiveActionRecord } from "@/types/preventiveAction";
import { PREVENTIVE_MAX_FILE_BYTES } from "@/types/preventiveAction";

export const runtime = "nodejs";

const PREFIX = "registrations/PREVENTIVE_ACTION/";

type StoredRow = { path: string; payload: PreventiveActionRecord };

function canWrite(user: { role?: string | null; id?: string | null }): boolean {
  return isDeveloperAdmin(user as any) || user.role === "SHO" || user.role === "SUPER_ADMIN";
}

function canViewRecord(
  user: { role?: string | null; district?: string | null; stationName?: string | null },
  record: PreventiveActionRecord
): boolean {
  if (user.role === "SUPER_ADMIN" || isDeveloperAdmin(user as any)) return true;
  if (user.district && record.district && user.district.toLowerCase() !== record.district.toLowerCase()) {
    return false;
  }
  if (["SP_DISTRICT", "DSP_SUBDIV", "ASP"].includes(String(user.role || ""))) {
    return true;
  }
  if (user.stationName && record.policeStation) {
    return user.stationName.toLowerCase() === record.policeStation.toLowerCase();
  }
  return true;
}

function validateAttachments(record: Partial<PreventiveActionRecord>): string | null {
  const list = Array.isArray(record.attachments) ? record.attachments : [];
  for (const att of list) {
    if ((att.sizeBytes || 0) > PREVENTIVE_MAX_FILE_BYTES) {
      return `File "${att.fileName}" exceeds the 10 MB limit.`;
    }
    const allowed = /^(image\/(jpeg|jpg|png)|application\/pdf)$/i.test(att.mimeType || "");
    if (!allowed) {
      return `File "${att.fileName}" must be PDF, JPG, or PNG.`;
    }
  }
  return null;
}

export async function GET(req: Request) {
  const user = await sessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Login required." }, { status: 401 });
  }

  const rows = await prisma.$queryRawUnsafe<StoredRow[]>(
    `SELECT path, payload FROM "ImportedJsonDocument" WHERE path LIKE $1 ORDER BY path DESC`,
    `${PREFIX}%`
  );

  const records = rows
    .map((r) => r.payload)
    .filter((rec): rec is PreventiveActionRecord => Boolean(rec && rec.id))
    .filter((rec) => canViewRecord(user, rec))
    .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));

  return NextResponse.json({ records });
}

export async function POST(req: Request) {
  const user = await sessionUser(req);
  if (!user || !canWrite(user)) {
    return NextResponse.json(
      { error: "Only SHO / Super Admin can register Preventive Action." },
      { status: 403 }
    );
  }

  const body = (await req.json().catch(() => null)) as PreventiveActionRecord | null;
  if (!body || !body.id) {
    return NextResponse.json({ error: "Invalid Preventive Action payload." }, { status: 400 });
  }

  const attError = validateAttachments(body);
  if (attError) {
    return NextResponse.json({ error: attError }, { status: 400 });
  }

  const isSubmit = body.status === "SUBMITTED";
  if (isSubmit) {
    if (!body.gdNumber?.trim()) {
      return NextResponse.json({ error: "GD/SD/DD Number is required." }, { status: 400 });
    }
    if (!body.actsAndSections || body.actsAndSections.length === 0) {
      return NextResponse.json({ error: "At least one Act & Section is required." }, { status: 400 });
    }
    if (!body.accusedList || body.accusedList.length === 0) {
      return NextResponse.json({ error: "At least one Accused is mandatory." }, { status: 400 });
    }
    if (!body.witnessList || body.witnessList.length === 0) {
      return NextResponse.json({ error: "At least one Witness is mandatory." }, { status: 400 });
    }
    if (!body.detailsOfIncident?.trim()) {
      return NextResponse.json({ error: "Details of Incident is required." }, { status: 400 });
    }
  }

  const nowIso = new Date().toISOString();
  const policeStation = body.policeStation || user.stationName || "";
  const district = body.district || user.district || "";
  const regYear = Number((body.reportingDate || nowIso).slice(0, 4)) || new Date().getFullYear();

  const saved = await prisma.$transaction(async (tx) => {
    const path = `${PREFIX}${body.id}`;
    const existingRows = await tx.$queryRawUnsafe<StoredRow[]>(
      `SELECT path, payload FROM "ImportedJsonDocument" WHERE path = $1`,
      path
    );
    const existing = existingRows[0]?.payload;

    let sequence = existing?.sequence || 0;
    let regNumber = existing?.regNumber || "";

    // Assign exact CCTNS format 0001/2026 per Police Station & Year on Submit
    if (isSubmit && (!regNumber || !/^\d{4}\/\d{4}$/.test(regNumber))) {
      const stationRows = await tx.$queryRawUnsafe<StoredRow[]>(
        `SELECT path, payload FROM "ImportedJsonDocument" WHERE path LIKE $1`,
        `${PREFIX}%`
      );
      let maxSeq = 0;
      for (const row of stationRows) {
        const rec = row.payload;
        if (!rec || rec.status !== "SUBMITTED") continue;
        if (
          rec.regYear === regYear &&
          (rec.policeStation || "").toLowerCase() === policeStation.toLowerCase()
        ) {
          if ((rec.sequence || 0) > maxSeq) maxSeq = rec.sequence;
        }
      }
      sequence = maxSeq + 1;
      regNumber = `${String(sequence).padStart(4, "0")}/${regYear}`;
    }

    const record: PreventiveActionRecord = {
      ...body,
      policeStation,
      district,
      state: body.state || "Haryana",
      regYear,
      sequence,
      regNumber,
      createdByOfficerId: existing?.createdByOfficerId || user.id || "",
      createdByOfficerName: existing?.createdByOfficerName || user.name || "",
      createdByRank: existing?.createdByRank || user.rankDisplay || user.rank || "",
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
      submittedAt: isSubmit ? existing?.submittedAt || nowIso : existing?.submittedAt,
    };

    await tx.$executeRawUnsafe(
      `INSERT INTO "ImportedJsonDocument" (path, payload) VALUES ($1, $2::jsonb)
       ON CONFLICT (path) DO UPDATE SET payload = EXCLUDED.payload`,
      path,
      JSON.stringify(record)
    );

    return record;
  });

  return NextResponse.json({ ok: true, record: saved });
}

export async function PATCH(req: Request) {
  return POST(req);
}

export async function DELETE(req: Request) {
  const user = await sessionUser(req);
  if (!user || !canWrite(user)) {
    return NextResponse.json(
      { error: "Only SHO / Super Admin can delete Preventive Action records." },
      { status: 403 }
    );
  }

  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) {
    return NextResponse.json({ error: "Record id is required." }, { status: 400 });
  }

  const path = `${PREFIX}${id}`;
  const rows = await prisma.$queryRawUnsafe<StoredRow[]>(
    `SELECT path, payload FROM "ImportedJsonDocument" WHERE path = $1`,
    path
  );
  if (!rows.length) {
    return NextResponse.json({ error: "Record not found." }, { status: 404 });
  }

  await prisma.$executeRawUnsafe(`DELETE FROM "ImportedJsonDocument" WHERE path = $1`, path);
  return NextResponse.json({ ok: true });
}
