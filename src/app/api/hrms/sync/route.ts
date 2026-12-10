import { NextResponse } from "next/server";
import { apiAccess } from "@/lib/apiSecurity";
import { syncHrmsPanipatUsers } from "@/lib/hrmsSync";

/**
 * Manual trigger for the HRMS pull sync.
 *
 * The sync changes officer assignments of real cases, so it is restricted to the
 * developer/super-admin account instead of being open to any logged-in user.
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

  try {
    const result = await syncHrmsPanipatUsers();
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
