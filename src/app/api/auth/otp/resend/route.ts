import { NextResponse } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/lib/serverSession";
import { OtpError, resendChallenge } from "@/lib/otpService";

export const runtime = "nodejs";

function clientIp(req: Request): string | null {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });

  try {
    const body = z.object({ challengeId: z.string().min(8).max(128) }).parse(await req.json());
    const challenge = await resendChallenge(body.challengeId, clientIp(req));
    return NextResponse.json({ ok: true, ...challenge });
  } catch (err) {
    if (err instanceof OtpError) {
      return NextResponse.json({ error: err.message, code: err.code, ...err.extra }, { status: err.status });
    }
    return NextResponse.json({ error: "Could not resend OTP." }, { status: 400 });
  }
}
