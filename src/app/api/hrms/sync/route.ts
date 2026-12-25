import { NextResponse } from "next/server";
import { apiAccess } from "@/lib/apiSecurity";
import { reconcileHrmsStoresFromPostgres, syncHrmsPanipatUsers } from "@/lib/hrmsSync";

/**
 * Manual trigger for the pull-only HRMS sync.
 *
 * - When HRMS_DATABASE_URL is configured: pulls read-only SELECT from HRMS into
 *   PostgreSQL (PoliceUnit, User, locations-master-store, accounts-master-store,
 *   station-roster/*, and audit logs).
 * - When HRMS_DATABASE_URL is not configured: reconciles all CMS master stores
 *   from the existing PostgreSQL PoliceUnit & User tables.
 */
async function handleSync(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  if (user.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { ok: false, error: "Developer access required to run the HRMS sync." },
      { status: 403 },
    );
  }

  const actor = { pno: user.pno, name: user.name };
  const modeParam = new URL(req.url).searchParams.get("mode");

  try {
    const result =
      modeParam === "reconcile" || !process.env.HRMS_DATABASE_URL
        ? await reconcileHrmsStoresFromPostgres(actor)
        : await syncHrmsPanipatUsers(actor);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "HRMS sync failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  return handleSync(req);
}

export async function GET(req: Request) {
  return handleSync(req);
}
