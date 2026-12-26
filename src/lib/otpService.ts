import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  describeSmsResponse,
  generateOtp,
  hashOtp,
  isDryRun,
  maskMobile,
  matchesOtp,
  normalizeMobile,
  sendOtpSms,
} from "@/lib/bsnlSms";

/**
 * PostgreSQL-backed OTP service for CMS login and password reset.
 * Mirrors HRMS `server/services/otp.js`:
 *  - Plaintext OTP is never stored (HMAC-SHA256 hash only)
 *  - Single-use challenge (`consumed_at`), 5-minute TTL, max 5 wrong attempts
 *  - Each new send cancels the previous unconsumed challenge for that user/purpose
 *  - Shared mobile numbers are never guessed (409 asks the officer to use UPC)
 */

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};

export const OTP_TTL_MINUTES = num(process.env.OTP_TTL_MINUTES, 5);
const MAX_ATTEMPTS = num(process.env.OTP_MAX_ATTEMPTS, 5);

export class OtpError extends Error {
  status: number;
  code: string;
  extra: Record<string, unknown>;
  constructor(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export interface ResolvedOtpIdentity {
  userId: string;
  pno: string;
  name: string;
  role: string;
  stationName: string;
  mobile: string | null;
  channel: "upc" | "mobile";
}

let tableEnsured = false;
async function ensureOtpTable(): Promise<void> {
  if (tableEnsured) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "otp_challenges" (
      "id" TEXT PRIMARY KEY,
      "user_id" TEXT NOT NULL,
      "pno" TEXT NOT NULL,
      "purpose" TEXT NOT NULL,
      "method" TEXT NOT NULL,
      "mobile" TEXT NOT NULL,
      "code_hash" TEXT NOT NULL,
      "attempts" INTEGER NOT NULL DEFAULT 0,
      "max_attempts" INTEGER NOT NULL DEFAULT 5,
      "expires_at" TIMESTAMPTZ NOT NULL,
      "consumed_at" TIMESTAMPTZ NULL,
      "ip" TEXT NULL,
      "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "otp_challenges_pno_purpose_idx"
      ON "otp_challenges" ("pno", "purpose")
      WHERE "consumed_at" IS NULL
  `);
  tableEnsured = true;
}

const normalizeCode = (code: unknown): string => String(code ?? "").replace(/\D/g, "").slice(0, 6);

function toIdentity(
  user: {
    id: string;
    pno: string;
    fullName: string;
    role: string;
    mobileNumber: string | null;
    unit: { name: string };
  },
  channel: "upc" | "mobile",
): ResolvedOtpIdentity {
  return {
    userId: user.id,
    pno: user.pno,
    name: user.fullName,
    role: user.role,
    stationName: user.unit?.name || "",
    mobile: normalizeMobile(user.mobileNumber),
    channel,
  };
}

async function resolveByUpc(raw: string): Promise<ResolvedOtpIdentity | null> {
  const user = await prisma.user.findFirst({
    where: {
      status: "ACTIVE",
      pno: { equals: raw, mode: "insensitive" },
    },
    include: { unit: { select: { name: true } } },
  });
  return user ? toIdentity(user, "upc") : null;
}

async function resolveByMobile(raw: string): Promise<ResolvedOtpIdentity | null> {
  const digits = normalizeMobile(raw);
  if (!digits) return null;

  const candidates = await prisma.user.findMany({
    where: {
      status: "ACTIVE",
      mobileNumber: { not: null },
    },
    include: { unit: { select: { name: true } } },
  });

  const matched = candidates.filter((u) => normalizeMobile(u.mobileNumber) === digits);
  if (matched.length === 0) return null;
  if (matched.length > 1) {
    throw new OtpError(
      409,
      "shared_mobile",
      "This mobile number is registered for more than one officer. Please sign in with your UPC.",
      { officers: matched.length },
    );
  }
  return toIdentity(matched[0], "mobile");
}

/** Auto-detects whether the officer entered a UPC or a 10-digit mobile number. */
export async function resolveAnyIdentity(identifier: string): Promise<ResolvedOtpIdentity | null> {
  const raw = String(identifier ?? "").trim();
  if (!raw) return null;
  const digits = normalizeMobile(raw) || "";
  const numeric = /^[+\d][\d\s().-]*$/.test(raw);
  const mobileFirst = numeric && digits.length >= 10;

  if (mobileFirst) {
    const byMobile = await resolveByMobile(raw);
    if (byMobile) return byMobile;
    return resolveByUpc(raw);
  }

  const byUpc = await resolveByUpc(raw);
  if (byUpc) return byUpc;
  if (digits.length >= 10) {
    return resolveByMobile(raw);
  }
  return null;
}

export interface StartedChallenge {
  challengeId: string;
  mobileMasked: string;
  expiresAt: string;
  expiresInMinutes: number;
  resendIn: number;
  dryRun: boolean;
}

export async function startChallenge(params: {
  identity: ResolvedOtpIdentity;
  purpose: "login" | "reset";
  ip?: string | null;
}): Promise<StartedChallenge> {
  await ensureOtpTable();
  const { identity, purpose, ip } = params;
  const target = normalizeMobile(identity.mobile);
  if (!target) {
    throw new OtpError(400, "no_mobile", "No valid mobile number is registered for this account.");
  }

  // Cancel any earlier live code for this user + purpose
  await prisma.$executeRaw`
    UPDATE "otp_challenges"
       SET "consumed_at" = NOW()
     WHERE "user_id" = ${identity.userId}
       AND "purpose" = ${purpose}
       AND "consumed_at" IS NULL
  `;

  const id = crypto.randomBytes(16).toString("hex");
  const code = generateOtp();
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);
  const codeHash = hashOtp(id, code);

  await prisma.$executeRaw`
    INSERT INTO "otp_challenges"
      ("id", "user_id", "pno", "purpose", "method", "mobile", "code_hash", "max_attempts", "expires_at", "ip")
    VALUES
      (${id}, ${identity.userId}, ${identity.pno}, ${purpose}, ${identity.channel}, ${target}, ${codeHash}, ${MAX_ATTEMPTS}, ${expiresAt}, ${ip || null})
  `;

  const sent = await sendOtpSms(target, code, purpose);
  if (!sent.ok) {
    await prisma.$executeRaw`
      UPDATE "otp_challenges" SET "consumed_at" = NOW() WHERE "id" = ${id}
    `;
    throw new OtpError(
      502,
      "sms_failed",
      "Could not send the code. Try again in a minute, or contact your admin.",
      { gateway: describeSmsResponse(sent.raw) },
    );
  }

  return {
    challengeId: id,
    mobileMasked: maskMobile(target),
    expiresAt: expiresAt.toISOString(),
    expiresInMinutes: OTP_TTL_MINUTES,
    resendIn: 0,
    dryRun: Boolean(sent.dryRun || isDryRun()),
  };
}

type ChallengeRow = {
  id: string;
  user_id: string;
  pno: string;
  purpose: "login" | "reset";
  method: "upc" | "mobile";
  mobile: string;
  code_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: Date;
  consumed_at: Date | null;
};

export async function resendChallenge(challengeId: string, ip?: string | null): Promise<StartedChallenge> {
  await ensureOtpTable();
  const rows = await prisma.$queryRaw<ChallengeRow[]>`
    SELECT * FROM "otp_challenges" WHERE "id" = ${challengeId} LIMIT 1
  `;
  const row = rows[0];
  if (!row) {
    throw new OtpError(404, "not_found", "This request has expired. Start again.");
  }
  if (row.consumed_at) {
    throw new OtpError(410, "consumed", "This code is no longer valid — a newer code was sent. Use the most recent SMS.");
  }

  const user = await prisma.user.findUnique({
    where: { id: row.user_id },
    include: { unit: { select: { name: true } } },
  });
  if (!user || user.status !== "ACTIVE") {
    throw new OtpError(404, "not_found", "Account not found or inactive.");
  }

  return startChallenge({
    identity: toIdentity(user, row.method),
    purpose: row.purpose,
    ip,
  });
}

export async function verifyChallenge(params: {
  challengeId: string;
  code: string;
  expectedPurpose?: "login" | "reset";
}): Promise<{ userId: string; pno: string; purpose: "login" | "reset"; method: "upc" | "mobile"; mobile: string }> {
  await ensureOtpTable();
  const rows = await prisma.$queryRaw<ChallengeRow[]>`
    SELECT * FROM "otp_challenges" WHERE "id" = ${params.challengeId} LIMIT 1
  `;
  const row = rows[0];
  if (!row) {
    throw new OtpError(404, "not_found", "This code is no longer valid. Start again.");
  }
  if (params.expectedPurpose && row.purpose !== params.expectedPurpose) {
    throw new OtpError(400, "wrong_purpose", "Invalid verification challenge.");
  }
  if (row.consumed_at) {
    throw new OtpError(410, "consumed", "This code was already used. Start again.");
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    throw new OtpError(410, "expired", "This code has expired. Send a new one.");
  }
  if (row.attempts >= row.max_attempts) {
    throw new OtpError(429, "too_many_attempts", "Too many wrong attempts. Send a new code.");
  }

  const submitted = normalizeCode(params.code);
  if (!matchesOtp(row.code_hash, params.challengeId, submitted)) {
    await prisma.$executeRaw`
      UPDATE "otp_challenges" SET "attempts" = "attempts" + 1 WHERE "id" = ${params.challengeId}
    `;
    const left = Math.max(0, row.max_attempts - (row.attempts + 1));
    throw new OtpError(
      400,
      "bad_code",
      "That code is not correct. If you asked for a new code, only the LATEST SMS works — older ones are cancelled.",
      { attemptsLeft: left },
    );
  }

  await prisma.$executeRaw`
    UPDATE "otp_challenges" SET "consumed_at" = NOW() WHERE "id" = ${params.challengeId}
  `;

  return {
    userId: row.user_id,
    pno: row.pno,
    purpose: row.purpose,
    method: row.method,
    mobile: row.mobile,
  };
}
