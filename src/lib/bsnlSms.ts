import crypto from "node:crypto";
import fs from "node:fs";

/**
 * BSNL (MSDG / crid.cerfgs.com) PUSH SMS — OTP only.
 * Mirrors HRMS `server/services/bsnlSms.js` with Haryana Police DLT templates.
 *
 * When BSNL credentials are not configured (or BSNL_DRY_RUN=true), automatically
 * falls back to dry-run mode (prints OTP to server console and `.otp-dryrun.log`
 * with masked mobile) so the full OTP login and reset flow can be tested safely.
 */

const DEFAULT_ENDPOINT = "https://crid.cerfgs.com/index.php/sendmsg";

const DEFAULT_TEMPLATE_LOGIN =
  "Your OTP for registration on {#alp#} is {#alp#}. Valid for 03 minutes. Cyber & IT Wing, Haryana Police, Govt. Of Haryana.";
const DEFAULT_TEMPLATE_RESET =
  "OTP for password reset is {#alp#} for {#alp#}. Valid for 03 minutes. Cyber & IT Wing. Haryana Police, Govt. Of Haryana.";

export function smsConfig() {
  return {
    endpoint: process.env.BSNL_SMS_URL || DEFAULT_ENDPOINT,
    username: (process.env.BSNL_USERNAME || "").trim(),
    key: (process.env.BSNL_KEY || "").trim(),
    senderId: (process.env.BSNL_SENDER_ID || "").trim(),
    entityId: (process.env.BSNL_ENTITY_ID || "").trim(),
    platform: (process.env.BSNL_PLATFORM_NAME || "Smart CMS").trim(),
    login: {
      id: (process.env.BSNL_TPL_LOGIN_ID || process.env.BSNL_TEMPLATE_ID || "").trim(),
      text: process.env.BSNL_TPL_LOGIN_TEXT || process.env.BSNL_TEMPLATE_TEXT || DEFAULT_TEMPLATE_LOGIN,
    },
    reset: {
      id: (process.env.BSNL_TPL_RESET_ID || process.env.BSNL_TEMPLATE_ID || "").trim(),
      text: process.env.BSNL_TPL_RESET_TEXT || process.env.BSNL_TEMPLATE_TEXT || DEFAULT_TEMPLATE_RESET,
    },
    unicode: String(process.env.BSNL_UNICODE || "").toLowerCase() === "true",
    dryRun: String(process.env.BSNL_DRY_RUN || "").toLowerCase() === "true",
  };
}

export function isSmsConfigured(): boolean {
  const c = smsConfig();
  return Boolean(c.username && c.key && c.senderId && c.entityId);
}

export function isDryRun(): boolean {
  return smsConfig().dryRun || !isSmsConfigured();
}

/** 10-digit Indian mobile, or null. Accepts +91 / 91 / 0 / spaces / dashes. */
export function normalizeMobile(value: unknown): string | null {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]/.test(digits)) return digits;
  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits.slice(2))) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0") && /^[6-9]/.test(digits.slice(1))) return digits.slice(1);
  return null;
}

/** Never expose a full mobile number to the browser or logs: 9876543210 -> 98XXXXXX10 */
export function maskMobile(value: unknown): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length < 4) return "••••••";
  return `${digits.slice(0, 2)}${"X".repeat(Math.max(0, digits.length - 4))}${digits.slice(-2)}`;
}

export function buildOtpMessage(otp: string, purpose: "login" | "reset" = "login"): string {
  const c = smsConfig();
  const tpl = purpose === "reset" ? c.reset : c.login;
  const values = purpose === "reset" ? [otp, c.platform] : [c.platform, otp];
  let i = 0;
  return String(tpl.text)
    .replace(/\{#alp#\}/gi, () => String(values[i++] ?? otp))
    .replace(/\{otp\}/gi, String(otp));
}

const toUnicodeEntities = (text: string): string =>
  Array.from(String(text)).map((ch) => `&#${ch.codePointAt(0)};`).join("");

export function describeSmsResponse(raw: unknown): string {
  const code = String(raw || "").slice(0, 3);
  switch (code) {
    case "401":
      return "BSNL rejected the credentials (username / key).";
    case "402":
      return "Submitted to BSNL.";
    case "404":
      return "BSNL internal error.";
    case "406":
      return "Invalid destination number.";
    case "411":
      return "Invalid sender id.";
    default:
      return `Unexpected gateway reply: ${String(raw || "").slice(0, 120) || "(empty)"}`;
  }
}

export async function sendOtpSms(
  mobile: string,
  otp: string,
  purpose: "login" | "reset" = "login",
): Promise<{ ok: boolean; dryRun?: boolean; raw: string; error?: string }> {
  const c = smsConfig();
  const number = normalizeMobile(mobile);
  if (!number) return { ok: false, raw: "INVALID_MOBILE", error: "Invalid mobile number" };

  const tpl = purpose === "reset" ? c.reset : c.login;
  const message = buildOtpMessage(otp, purpose);

  if (c.dryRun || !isSmsConfigured()) {
    const line = `${new Date().toISOString()} ${otp} ${maskMobile(number)} "${message}"`;
    console.log(`[bsnl-sms][DRY-RUN] OTP ${otp} -> ${maskMobile(number)} | "${message}"`);
    try {
      fs.appendFileSync(process.env.OTP_DRY_RUN_LOG || ".otp-dryrun.log", `${line}\n`);
    } catch {
      // Read-only FS must never break sign-in
    }
    return { ok: true, dryRun: true, raw: "DRY_RUN" };
  }

  const body = new URLSearchParams({
    mobileno: number,
    senderid: c.senderId,
    content: c.unicode ? toUnicodeEntities(message) : message,
    username: c.username,
    key: c.key,
    smsservicetype: c.unicode ? "unicodeotpmsg" : "otpmsg",
    entityid: c.entityId,
  });
  if (tpl.id) body.set("templateid", tpl.id);

  try {
    const res = await fetch(c.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(15000),
    });
    const raw = (await res.text()).trim();
    console.log(`[bsnl-sms] reply "${raw}" -> ${maskMobile(number)}`);
    return { ok: raw.startsWith("402"), raw };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[bsnl-sms] request failed:", msg);
    return { ok: false, raw: "NETWORK", error: msg };
  }
}

export const generateOtp = (): string => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");

export function hashOtp(challengeId: string, code: string): string {
  const secret = process.env.OTP_SECRET || process.env.CMS_SESSION_SECRET || "cms-otp-hash-secret";
  return crypto.createHmac("sha256", secret).update(`${challengeId}:${String(code)}`).digest("hex");
}

export function matchesOtp(storedHash: string, challengeId: string, code: string): boolean {
  if (!storedHash || !code) return false;
  const got = Buffer.from(hashOtp(challengeId, code));
  const want = Buffer.from(String(storedHash));
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
