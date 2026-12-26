import { NextResponse } from "next/server";
import { z } from "zod";
import {
  issueSession,
  sameOrigin,
  SESSION_DURATION_MS,
  usesDemoSession,
  viewableOfficer,
} from "@/lib/serverSession";
import { recordLoginAudit } from "@/lib/loginAudit";
import { OtpError, verifyChallenge } from "@/lib/otpService";

export const runtime = "nodejs";

const cookieOptions = (req: Request, expires: number) => ({
  httpOnly: true,
  sameSite: "strict" as const,
  secure: req.url.startsWith("https://"),
  path: "/",
  expires: new Date(expires),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });

  try {
    const body = z
      .object({
        challengeId: z.string().min(8).max(128),
        code: z.string().min(4).max(10),
      })
      .parse(await req.json());

    const verified = await verifyChallenge({
      challengeId: body.challengeId,
      code: body.code,
      expectedPurpose: "login",
    });

    const user = await viewableOfficer(verified.userId);
    if (!user) {
      return NextResponse.json({ error: "Account not found or inactive." }, { status: 404 });
    }

    const expires = Date.now() + SESSION_DURATION_MS;
    await recordLoginAudit({
      req,
      action: "LOGIN_SUCCESS",
      userId: user.id,
      userPno: user.pno,
      userRole: user.role,
      entityId: user.id,
      details: {
        userName: user.name,
        rank: user.rank,
        stationName: user.stationName,
        method: `OTP_${verified.method.toUpperCase()}`,
      },
    });

    const response = NextResponse.json({ user, sessionUser: user, viewAsActive: false });
    response.cookies.set(
      "cms_session",
      issueSession(user.id, undefined, usesDemoSession(user), null, expires),
      cookieOptions(req, expires),
    );
    return response;
  } catch (err) {
    if (err instanceof OtpError) {
      await recordLoginAudit({
        req,
        action: "LOGIN_FAILED",
        userId: null,
        userPno: null,
        userRole: null,
        entityId: "otp",
        details: { reason: `OTP_${err.code}`, message: err.message },
      });
      return NextResponse.json({ error: err.message, code: err.code, ...err.extra }, { status: err.status });
    }
    return NextResponse.json({ error: "Invalid verification request." }, { status: 400 });
  }
}
