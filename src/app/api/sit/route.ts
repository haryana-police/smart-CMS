import { apiAccess } from "@/lib/apiSecurity";
import { createSit, listSits, sitErrorResponse } from "@/services/sitService";
import { z } from "zod";

export const runtime = "nodejs";

const memberSchema = z.object({
  userId: z.string().trim().min(1).optional(),
  name: z.string().trim().max(150).optional(),
  rank: z.string().trim().max(100).optional(),
  pno: z.string().trim().max(100).optional(),
  isHead: z.boolean().optional(),
});

const createSchema = z.object({
  title: z.string().trim().max(200).optional(),
  purpose: z.string().trim().max(4000).optional(),
  firIds: z.array(z.string().trim().min(1)).min(1).max(500),
  members: z.array(memberSchema).min(1).max(200),
});

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const params = new URL(req.url).searchParams;
    const result = await listSits(user, {
      search: params.get("search") || undefined,
      status: params.get("status") || undefined,
      page: Number.parseInt(params.get("page") || "1", 10) || 1,
      limit: Number.parseInt(params.get("limit") || "10", 10) || 10,
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}

export async function POST(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message || "Invalid SIT request." },
        { status: 400 },
      );
    }
    const sit = await createSit(user, parsed.data);
    return Response.json({ sit }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}
