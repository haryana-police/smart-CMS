import { z } from 'zod';
import { apiAccess } from '@/lib/apiSecurity';
import { isDeveloperAdmin } from '@/lib/developerAdmin';
import { resolveReachableInvestigationServer } from '@/lib/aiInvestigationProcess';
import { getInvestigationUrls, getInvestigationSsoSecret, AiInvestigationConfigError } from '@/lib/aiInvestigationSso';
import { AiInvestigationError, launchAiInvestigation } from '@/services/aiInvestigationService';

export const runtime = 'nodejs';
export const maxDuration = 60;

const LaunchRequestSchema = z.object({
  firId: z.string().trim().min(1).max(120).optional(),
  view: z.string().trim().min(1).max(40).optional(),
});

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!isDeveloperAdmin(user)) {
    return Response.json({ error: 'AI Investigation is restricted strictly to Developer Admin.' }, { status: 403 });
  }

  try {
    getInvestigationSsoSecret();
    const { publicUrl } = getInvestigationUrls(req);
    let reachable = false;
    try {
      const resolved = await resolveReachableInvestigationServer({ req, allowAutostart: false });
      reachable = resolved.ok;
    } catch {
      reachable = false;
    }
    return Response.json({ ok: true, configured: true, reachable, publicUrl }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = error instanceof AiInvestigationConfigError ? error.status : 500;
    const message = error instanceof Error ? error.message : 'AI Investigation configuration error.';
    return Response.json({ ok: false, configured: false, reachable: false, error: message }, { status });
  }
}

export async function POST(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!isDeveloperAdmin(user)) {
    return Response.json({ error: 'AI Investigation is restricted strictly to Developer Admin.' }, { status: 403 });
  }

  let body: unknown = {};
  try {
    const text = await req.text();
    body = text.trim() ? JSON.parse(text) : {};
  } catch {
    return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = LaunchRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Invalid AI Investigation launch parameters.' }, { status: 400 });
  }

  try {
    const result = await launchAiInvestigation(user, { ...parsed.data, req });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof AiInvestigationError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error('AI Investigation launch error:', error);
    return Response.json({ error: 'Failed to launch AI Investigation.' }, { status: 500 });
  }
}
