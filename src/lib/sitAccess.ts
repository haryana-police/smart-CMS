import { ensureSitTables } from "@/lib/sitSchema";
import { prisma } from "@/lib/prisma";

/**
 * FIR ids the user can view because they created or are a member of a SIT.
 * The session resolver attaches this list to UserSession.sitFirIds so every
 * existing `isFirVisibleToUser` check (server and client) honours SIT
 * membership without extra queries per page.
 */
export async function getSitAccessFirIds(
  user?: { id?: string | null; role?: string | null } | null,
): Promise<string[]> {
  if (!user?.id) return [];
  // SUPER_ADMIN sees every FIR anyway; skipping the lookup keeps the common
  // developer-admin requests free of an extra query.
  if (String(user.role || "").trim().toUpperCase() === "SUPER_ADMIN") return [];

  try {
    await ensureSitTables();
    const rows = await prisma.sitFir.findMany({
      where: {
        sit: {
          status: "ACTIVE",
          OR: [
            { createdById: user.id },
            { members: { some: { userId: user.id } } },
          ],
        },
      },
      select: { firId: true },
      distinct: ["firId"],
    });
    return Array.from(new Set(rows.map((row) => row.firId))).sort();
  } catch (error) {
    // Never break login or any other API call because SIT access lookup failed.
    console.error("[sit] access lookup failed:", error);
    return [];
  }
}
