import { NextResponse } from "next/server";
import { scryptSync, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { sessionUser, sameOrigin } from "@/lib/serverSession";
import { prisma } from "@/lib/prisma";
import { hashPin, resetAccountPassword } from "@/services/accountMasterService";

export const runtime = "nodejs";

function verifyStoredPassword(plain: string, storedHash: string): boolean {
  const parts = String(storedHash || "").split(":");
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = scryptSync(plain, salt, 64);
    const expected = Buffer.from(hashHex, "hex");
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const user = await sessionUser(req);
  if (!user) return NextResponse.json({ error: "Login required." }, { status: 401 });
  if (!sameOrigin(req)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });

  try {
    const body = z
      .object({
        currentPassword: z.string().optional(),
        newPassword: z
          .string()
          .min(4, "New password must be at least 4 characters long.")
          .max(100),
      })
      .parse(await req.json());

    const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser) {
      return NextResponse.json({ error: "User account not found." }, { status: 404 });
    }

    if (body.currentPassword && body.currentPassword.trim().length > 0) {
      const ok = verifyStoredPassword(body.currentPassword, dbUser.passwordHash);
      if (!ok) {
        return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
      }
    }

    const nextHash = hashPin(body.newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: nextHash, updatedAt: new Date() },
    });

    await resetAccountPassword(user.id, body.newPassword, user.pno, user.name).catch(() => {});

    return NextResponse.json({ ok: true, message: "Password updated successfully." });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: err.issues[0]?.message || "Invalid password input." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update password." },
      { status: 500 }
    );
  }
}
