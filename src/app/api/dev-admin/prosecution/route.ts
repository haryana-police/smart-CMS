import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/serverSession";
import { isDeveloperAdmin } from "@/lib/developerAdmin";
import { readRuntimeJson, writeRuntimeJson, removeRuntimeJson } from "@/lib/runtimeJsonStore";
import { iifViRecordPath, readIifViRecord } from "@/services/iifViRepository";

export const runtime = "nodejs";

const BACKUP_ROOT = path.join(process.cwd(), "prisma", "backup", "dev-admin");

const iifViiStorePath = (id: string) =>
  path.join(
    process.env.CMS_IIF_VII_STORE_DIR || path.join(process.cwd(), "prisma", "iif-vii"),
    createHash("sha256").update(id).digest("hex") + ".json"
  );

const affidavitDirectory = (owner: string) =>
  path.join(process.cwd(), "prisma", "court-affidavits", createHash("sha256").update(owner).digest("hex"));
const affidavitPath = (owner: string, kind: string, id: string) =>
  path.join(affidavitDirectory(owner), createHash("sha256").update(JSON.stringify([kind, id])).digest("hex") + ".json");

async function backup(kind: string, key: string, row: unknown) {
  const dir = path.join(BACKUP_ROOT, "Prosecution");
  await fs.mkdir(dir, { recursive: true });
  const safe = key.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  await fs.writeFile(
    path.join(dir, `${kind}-${safe}.json`),
    JSON.stringify({ at: Date.now(), kind, key, row }),
    "utf8"
  );
  await fs.appendFile(
    path.join(BACKUP_ROOT, "audit.log"),
    JSON.stringify({ at: new Date().toISOString(), action: "delete-prosecution-record", kind, key }) + "\n",
    "utf8"
  );
}

/**
 * Developer Admin: table-level delete for the prosecution stores.
 *
 * kind=iif-vi      &firId=…                       (whole saved IIF-VI record)
 * kind=iif-vii     &firId=…&appealId=…            (one appeal; the file is removed when empty)
 * kind=affidavit   &ownerId=…&docKind=bail|status&id=…  (saved bail reply / status report)
 * kind=scrutiny    &id=…                           (any officer's scrutiny record)
 *
 * Every deletion copies the row to prisma/backup/dev-admin/Prosecution and appends
 * prisma/backup/dev-admin/audit.log before the live store changes.
 */
export async function DELETE(req: Request) {
  const user = await sessionUser(req);
  if (!isDeveloperAdmin(user)) {
    return NextResponse.json({ error: "Developer Admin only." }, { status: 403 });
  }
  const params = new URL(req.url).searchParams;
  const kind = params.get("kind") || "";
  const by = user?.id;

  try {
    if (kind === "iif-vi") {
      const firId = params.get("firId") || "";
      if (!firId) return NextResponse.json({ error: "firId is required." }, { status: 400 });
      const file = iifViRecordPath(firId);
      const record = await readIifViRecord(file);
      if (!record) return NextResponse.json({ error: "IIF-VI record not found." }, { status: 404 });
      await backup(`IIF-VI`, firId, record);
      await removeRuntimeJson(file);
      return NextResponse.json({ ok: true, kind, firId, restoreWindowHours: 24, by });
    }

    if (kind === "iif-vii") {
      const firId = params.get("firId") || "";
      const appealId = params.get("appealId") || "";
      if (!firId) return NextResponse.json({ error: "firId is required." }, { status: 400 });
      const file = iifViiStorePath(firId);
      const appeals = await readRuntimeJson<{ id: string }[]>(file).catch(() => null);
      if (!appeals) return NextResponse.json({ error: "IIF-VII record not found." }, { status: 404 });
      if (!appealId) {
        await backup("IIF-VII", firId, appeals);
        await removeRuntimeJson(file);
        return NextResponse.json({ ok: true, kind, firId, deleted: appeals.length, restoreWindowHours: 24, by });
      }
      const target = appeals.find(appeal => appeal.id === appealId);
      if (!target) return NextResponse.json({ error: "Appeal not found." }, { status: 404 });
      await backup("IIF-VII", `${firId}-${appealId}`, target);
      const next = appeals.filter(appeal => appeal.id !== appealId);
      if (next.length) await writeRuntimeJson(file, next);
      else await removeRuntimeJson(file);
      return NextResponse.json({ ok: true, kind, firId, appealId, deleted: 1, restoreWindowHours: 24, by });
    }

    if (kind === "affidavit") {
      const ownerId = params.get("ownerId") || "";
      const docKind = params.get("docKind") || "";
      const id = params.get("id") || "";
      if (!ownerId || !["bail", "status"].includes(docKind) || !id) {
        return NextResponse.json({ error: "ownerId, docKind and id are required." }, { status: 400 });
      }
      const file = affidavitPath(ownerId, docKind, id);
      const saved = await readRuntimeJson<unknown>(file).catch(() => null);
      if (!saved) return NextResponse.json({ error: "Saved court document not found." }, { status: 404 });
      await backup("Affidavit", `${docKind}-${id}`, saved);
      await removeRuntimeJson(file);
      return NextResponse.json({ ok: true, kind, docKind, id, restoreWindowHours: 24, by });
    }

    if (kind === "scrutiny") {
      const id = params.get("id") || "";
      if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });
      const rows = await prisma.$queryRawUnsafe<{ payload: unknown }[]>(
        `SELECT payload FROM "ScrutinyRecord" WHERE id = $1 LIMIT 1`,
        id
      );
      if (!rows.length) return NextResponse.json({ error: "Scrutiny record not found." }, { status: 404 });
      await backup("Scrutiny", id, rows[0].payload);
      await prisma.$transaction([
        prisma.$executeRawUnsafe(`DELETE FROM "ScrutinyRecord" WHERE id = $1`, id),
        prisma.$executeRawUnsafe(
          `INSERT INTO "CaseDocumentEvent" (kind, "recordId", "officerId", action) VALUES ('SCRUTINY', $1, $2, 'DELETE')`,
          id,
          by || null
        ),
      ]);
      return NextResponse.json({ ok: true, kind, id, restoreWindowHours: 24, by });
    }

    return NextResponse.json({ error: "Unknown kind." }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Delete failed." },
      { status: 500 }
    );
  }
}
