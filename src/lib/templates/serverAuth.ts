import { NextResponse } from "next/server";
import { sessionUser } from "@/lib/serverSession";
import { isDeveloperAdmin } from "@/lib/developerAdmin";

export async function requireSignedIn(req: Request) {
  const user = await sessionUser(req);
  if (!user) {
    return { user: null, errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { user, errorResponse: null };
}

export async function requireDevAdmin(req: Request) {
  const user = await sessionUser(req);
  if (!user) {
    return { user: null, errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (!isDeveloperAdmin(user)) {
    return {
      user: null,
      errorResponse: NextResponse.json({ error: "Developer Admin only." }, { status: 403 }),
    };
  }
  return { user, errorResponse: null };
}
