import { NextResponse } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/lib/serverSession";
import { prisma } from "@/lib/prisma";
import { hashPin } from "@/services/accountMasterService";
import { OtpError, verifyChallenge } from "@/lib/otpService";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });

  try {
    const body = z
      .object({
        challengeId: z.string().min(8).max(128),
        code: z.string().min(4).max(10),
        newPassword: z.string().min(4, "Password must be at least 4 characters long.").max(100),
      })
      .parse(await req.json());

    const verified = await verifyChallenge({
      challengeId: body.challengeId,
      code: body.code,
      expectedPurpose: "reset",
    });

    await prisma.user.update({
      where: { id: verified.userId },
      data: { passwordHash: hashPin(body.newPassword) },
    });

    return NextResponse.json({ ok: true, message: "Password updated successfully." });
  } catch (err) {
    if (err instanceof OtpError) {
      return NextResponse.json({ error: err.message, code: err.code, ...err.extra }, { status: err.status });
    }
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message || "Invalid input." }, { status: 400 });
    }
    return NextResponse.json({ error: "Could not reset password." }, { status: 400 });
  }
}
