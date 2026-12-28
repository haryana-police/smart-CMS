import { NextResponse } from "next/server";
import { z } from "zod";
import path from "node:path";
import { sameOrigin, sessionUser } from "@/lib/serverSession";
import { readCaseRecordsByIds, withCaseRecordTransaction, writeCaseRecordSubset } from "@/lib/runtimeJsonStore";
import { isFirVisibleToUser } from "@/lib/firIntegrity";
import { isZeroFirRecord } from "@/lib/zeroFir";
import type { FIRItem } from "@/types";

export const runtime = "nodejs";

const transferSchema = z.object({
  firId: z.string().min(1),
  transferType: z.enum(["INTRA_STATE", "OUT_OF_STATE"]),
  targetState: z.string().max(120).optional(),
  targetDistrict: z.string().max(120).optional(),
  targetPs: z.string().min(1).max(200),
  targetAddress: z.string().max(500).optional(),
  remarks: z.string().max(1000).optional(),
});

const file = path.join(process.cwd(), "prisma", "firs-store.json");

export async function POST(req: Request) {
  const user = await sessionUser(req);
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });
  if (!sameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });

  try {
    const body = transferSchema.parse(await req.json());
    const canTransfer = user.role === "SHO" || user.role === "SUPER_ADMIN" || user.role === "SP_DISTRICT" || user.role === "DSP_SUBDIV";
    if (!canTransfer) {
      return NextResponse.json({ error: "Only SHO or supervisory officers can transfer a Zero FIR." }, { status: 403 });
    }

    const updated = await withCaseRecordTransaction("firs", async (db) => {
      const [existing] = await readCaseRecordsByIds<FIRItem>("firs", [body.firId], file, db);
      if (!existing) throw new Error("NOT_FOUND");
      if (!isFirVisibleToUser(user, existing)) throw new Error("FORBIDDEN");
      if (!isZeroFirRecord(existing)) throw new Error("NOT_ZERO_FIR");
      if (existing.convertedRegularFirNumber) throw new Error("ALREADY_CONVERTED");

      const nowIso = new Date().toISOString();
      const targetState = body.transferType === "OUT_OF_STATE" ? (body.targetState || "").trim() || "Other State" : "Haryana";
      const targetDistrict = (body.targetDistrict || "").trim();
      const targetPs = body.targetPs.trim();
      const remarks = (body.remarks || "").trim();

      const next: FIRItem = {
        ...existing,
        zeroFirStatus: "TRANSFERRED",
        zeroFirTransferType: body.transferType,
        zeroFirTargetState: targetState,
        zeroFirTargetDistrict: targetDistrict || undefined,
        zeroFirTargetPs: targetPs,
        zeroFirTargetAddress: (body.targetAddress || "").trim() || undefined,
        zeroFirTransferredAt: nowIso,
        zeroFirTransferredBy: user.name,
        zeroFirTransferRemarks: remarks || undefined,
        actionTakenData: {
          ...existing.actionTakenData,
          actionTakenType: "TRANSFERRED",
          transferredPs: targetPs,
          transferredDistrict: targetDistrict || targetState,
        },
        updatedAt: nowIso,
        persistenceVersion: (existing.persistenceVersion || 0) + 1,
        auditTrail: [
          ...(existing.auditTrail || []),
          {
            id: `aud_zf_${Date.now()}`,
            timestamp: nowIso,
            action: "ZERO_FIR_TRANSFERRED",
            officerName: user.name,
            role: user.role,
            details: `Zero FIR transferred (${body.transferType === "OUT_OF_STATE" ? "Out of State" : "Within State"}) to ${targetPs}${targetDistrict ? `, ${targetDistrict}` : ""}${body.transferType === "OUT_OF_STATE" && targetState ? ` (${targetState})` : ""}${remarks ? ` — ${remarks}` : ""}`,
          },
        ],
      };

      await writeCaseRecordSubset("firs", file, [next], db, user.id);
      return next;
    });

    return NextResponse.json({ success: true, fir: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Transfer failed";
    if (msg === "NOT_FOUND") return NextResponse.json({ error: "Zero FIR not found." }, { status: 404 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Access denied for this Zero FIR." }, { status: 403 });
    if (msg === "NOT_ZERO_FIR") return NextResponse.json({ error: "Only Zero FIR records can be transferred here." }, { status: 400 });
    if (msg === "ALREADY_CONVERTED") return NextResponse.json({ error: "This Zero FIR has already been converted to a Regular FIR." }, { status: 409 });
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
