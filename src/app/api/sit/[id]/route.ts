import { apiAccess } from "@/lib/apiSecurity";
import { deleteSit, getSit, sitErrorResponse, updateSit } from "@/services/sitService";
import { z } from "zod";

export const runtime = "nodejs";

const memberSchema = z.object({
  userId: z.string().trim().min(1).optional(),
  name: z.string().trim().max(150).optional(),
  rank: z.string().trim().max(100).optional(),
  pno: z.string().trim().max(100).optional(),
  isHead: z.boolean().optional(),
});

const updateSchema = z.object({
  title: z.string().trim().max(200).nullable().optional(),
  purpose: z.string().trim().max(4000).nullable().optional(),
  firIds: z.array(z.string().trim().min(1)).min(1).max(500).optional(),
  members: z.array(memberSchema).min(1).max(200).optional(),
  action: z.enum(["close", "reopen"]).optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const { id } = await context.params;
    const sit = await getSit(user, decodeURIComponent(id || "").trim());
    return Response.json({ sit }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const { id } = await context.params;
    const parsed = updateSchema.safeParse(await req.json());
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message || "Invalid SIT update." },
        { status: 400 },
      );
    }
    const sit = await updateSit(user, decodeURIComponent(id || "").trim(), parsed.data);
    return Response.json({ sit }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const { id } = await context.params;
    const result = await deleteSit(user, decodeURIComponent(id || "").trim());
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}
