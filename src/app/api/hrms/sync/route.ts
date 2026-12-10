import { NextResponse } from "next/server";
import { syncHrmsPanipatUsers } from "@/lib/hrmsSync";

async function handleSync() {
  try {
    const result = await syncHrmsPanipatUsers();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "HRMS sync failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST() {
  return handleSync();
}

export async function GET() {
  return handleSync();
}
