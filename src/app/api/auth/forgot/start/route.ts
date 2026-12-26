import { NextResponse } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/lib/serverSession";
import { OtpError, resolveAnyIdentity, startChallenge } from "@/lib/otpService";

export const runtime = "nodejs";

function clientIp(req: Request): string | null {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });

  try {
    const body = z.object({ identifier: z.string().min(1).max(100) }).parse(await req.json());
    const identity = await resolveAnyIdentity(body.identifier);
    if (!identity) {
      return NextResponse.json(
        { error: "No active account found for that UPC or mobile number." },
        { status: 404 },
      );
    }

    const challenge = await startChallenge({
      identity,
      purpose: "reset",
      ip: clientIp(req),
    });

    return NextResponse.json({ ok: true, ...challenge });
  } catch (err) {
    if (err instanceof OtpError) {
      return NextResponse.json({ error: err.message, code: err.code, ...err.extra }, { status: err.status });
    }
    return NextResponse.json({ error: "Invalid password reset request." }, { status: 400 });
  }
}
