import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { normalizeHrmsMobile } from "@/lib/hrmsSync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Instant contact mirror from HRMS/SETU.
 *
 * HRMS/SETU owns a person's contact details, while CMS keeps its own
 * `User.mobileNumber` (OTP login, profile drawer) that the daily HRMS pull
 * only copies at 00:01 IST. SETU calls this endpoint right after a
 * contact edit is saved, so the CMS login number follows the edit the moment
 * it is committed instead of waiting for the next pull.
 *
 * Guarded by a shared secret (`x-hrms-sync-secret` = CMS_HRMS_SYNC_SECRET);
 * the endpoint is REFUSED unless the secret is configured on both sides.
 * A blank / shared number never overwrites a working one — the same rule the
 * pull sync follows.
 */
const bodySchema = z.object({
  upc: z.string().min(1).max(64),
  mobile: z.string().max(64).nullable().optional(),
  email: z.string().max(200).nullable().optional(),
});

export async function POST(req: Request) {
  const secret = (process.env.CMS_HRMS_SYNC_SECRET || "").trim();
  if (!secret) {
    return NextResponse.json({ error: "HRMS contact sync is not configured." }, { status: 503 });
  }
  const supplied = (req.headers.get("x-hrms-sync-secret") || "").trim();
  if (!supplied || supplied !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const pno = body.upc.trim().toUpperCase();
  const user = await prisma.user.findFirst({
    where: { pno: { equals: pno, mode: "insensitive" } },
    select: { id: true, pno: true, mobileNumber: true, email: true },
  });
  // Not every HRMS person has a CMS login (station staff are roster-only).
  if (!user) return NextResponse.json({ ok: true, changed: false, skipped: "not_a_cms_account" });

  const data: { mobileNumber?: string; email?: string } = {};

  const mobile = normalizeHrmsMobile(body.mobile);
  if (mobile && mobile !== user.mobileNumber) {
    const holder = await prisma.user.findFirst({
      where: { mobileNumber: mobile, NOT: { id: user.id } },
      select: { id: true },
    });
    if (!holder) data.mobileNumber = mobile;
  }

  const email = (body.email || "").trim() || null;
  if (email && email !== user.email) {
    const holder = await prisma.user.findFirst({
      where: { email, NOT: { id: user.id } },
      select: { id: true },
    });
    if (!holder) data.email = email;
  }

  if (!Object.keys(data).length) {
    return NextResponse.json({ ok: true, changed: false });
  }
  await prisma.user.update({ where: { id: user.id }, data });
  return NextResponse.json({ ok: true, changed: true, fields: Object.keys(data) });
}
