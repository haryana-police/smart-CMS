import { apiAccess, forbidden } from "@/lib/apiSecurity";
import { prisma } from "@/lib/prisma";
import { demoEnabled } from "@/lib/serverSession";

export const runtime = "nodejs";

/** Station names are compared the same way the HRMS sync keys its documents. */
function stationKey(value: string | undefined | null): string {
  return String(value || "")
    .toLowerCase()
    .replace(/^(police station|ps)\s+/, "")
    .trim()
    .replace(/\s+/g, "-");
}

const DISTRICT_WIDE_ROLES = new Set(["SUPER_ADMIN", "SP_DISTRICT", "DSP_SUBDIV"]);

export async function GET(request: Request) {
  const actor = await apiAccess(request);
  if (actor instanceof Response) return actor;
  if (process.env.NODE_ENV === "production" && demoEnabled()) return forbidden();

  const requested = new URL(request.url).searchParams.get("station");
  const ownKey = stationKey(actor.stationName);
  const key = requested ? stationKey(requested) : ownKey;

  // Only the station's own staff, or a district-level supervisor, may read a roster.
  if (key !== ownKey && !DISTRICT_WIDE_ROLES.has(String(actor.role || ""))) return forbidden();

  // PostgreSQL is the single source of truth: the roster document is written by
  // `npm run hrms:sync` straight from HRMS. There is deliberately no file-based
  // fallback, so the CMS can never show a stale bundled roster.
  const document = key
    ? await prisma.importedJsonDocument.findUnique({ where: { path: `station-roster/${key}.json` } })
    : null;

  return Response.json(
    {
      members: document?.payload ?? [],
      synced: Boolean(document),
      source: document ? "live" : "none",
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
