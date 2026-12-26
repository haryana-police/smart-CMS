import { z } from 'zod';
import { apiAccess, forbidden } from '@/lib/apiSecurity';
import { resolveFeatureRuntime } from '@/lib/aiConfig';
import {
  askCrimeGpt,
  getCrimeGptModelCandidates,
  isCrimeGptConfigured,
  rerunCrimeGptQuery,
  type CrimeGptTurn,
} from '@/services/crimeGptService';
import { canUseCrimeGpt } from '@/lib/crimeGptAccess';
import {
  appendCrimeGptTurn,
  clearCrimeGptSessions,
  createCrimeGptSession,
  deleteCrimeGptSession,
  listCrimeGptSessions,
  updateCrimeGptMessageRows,
  updateCrimeGptSession,
} from '@/services/crimeGptSessionStore';

export const runtime = 'nodejs';
export const maxDuration = 90;

const NO_STORE = { 'Cache-Control': 'no-store' };

const createSchema = z.object({
  action: z.literal('create'),
  title: z.string().trim().min(1).max(120).optional(),
});

const rerunSchema = z.object({
  action: z.literal('rerun'),
  sessionId: z.string().trim().min(1, 'sessionId is required.'),
  messageId: z.string().trim().min(1, 'messageId is required.'),
});

const askSchema = z.object({
  action: z.literal('ask').optional(),
  question: z.string().trim().min(1, 'Question is required.').max(2000),
  sessionId: z.string().trim().min(1).nullable().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      })
    )
    .max(12)
    .optional(),
});

const postSchema = z.union([createSchema, rerunSchema, askSchema]);

const patchSchema = z
  .object({
    sessionId: z.string().trim().min(1, 'sessionId is required.'),
    title: z.string().trim().min(1).max(120).optional(),
    pinned: z.boolean().optional(),
    makeActive: z.boolean().optional(),
  })
  .refine(
    (v) => v.title !== undefined || v.pinned !== undefined || v.makeActive !== undefined,
    { message: 'Provide title, pinned, or makeActive to update.' }
  );

function jsonNoStore(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE });
}

async function requireCrimeGptActor(req: Request) {
  const actor = await apiAccess(req);
  if (actor instanceof Response) return actor;
  if (!canUseCrimeGpt(actor)) {
    return forbidden('CrimeGPT is available to the SP, ASP and Developer Administrator only.');
  }
  return actor;
}

function handleError(err: unknown, fallback: string): Response {
  if (err instanceof z.ZodError) {
    return jsonNoStore({ error: err.issues[0]?.message || 'Invalid CrimeGPT request.' }, 400);
  }
  const message = err instanceof Error ? err.message : fallback;
  return jsonNoStore({ error: message }, 500);
}

export async function GET(req: Request) {
  const actor = await requireCrimeGptActor(req);
  if (actor instanceof Response) return actor;

  const actorKey = actor.id || 'cms_developer_admin';
  const stored = await listCrimeGptSessions(actorKey);
  const runtime = await resolveFeatureRuntime('crimegpt').catch(() => null);
  const configured = Boolean(runtime?.apiKey && runtime.enabled) || isCrimeGptConfigured();
  const models = runtime
    ? [runtime.model, ...runtime.fallbackModels].filter(
        (m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx
      )
    : getCrimeGptModelCandidates();
  return jsonNoStore({
    configured,
    models,
    sessions: stored.sessions,
    lastActiveSessionId: stored.lastActiveSessionId,
  });
}

async function handleRerunPost(
  actorKey: string,
  parsed: z.infer<typeof rerunSchema>
): Promise<Response> {
  const { sessions } = await listCrimeGptSessions(actorKey);
  const targetSession = sessions.find((s) => s.id === parsed.sessionId);
  if (!targetSession) {
    return jsonNoStore({ error: 'Chat session not found.' }, 404);
  }
  const targetMsg = targetSession.messages.find(
    (m) => m.id === parsed.messageId && m.role === 'assistant'
  );
  if (!targetMsg) {
    return jsonNoStore({ error: 'Assistant message not found.' }, 404);
  }
  if (!targetMsg.sql) {
    return jsonNoStore({ error: 'No SQL query saved on this message.' }, 400);
  }

  const rerun = await rerunCrimeGptQuery(targetMsg.sql);
  const updated = await updateCrimeGptMessageRows(actorKey, parsed.sessionId, parsed.messageId, rerun);
  if (!updated) {
    return jsonNoStore({ error: 'Failed to update session rows.' }, 404);
  }
  return jsonNoStore({ session: updated.session, message: updated.message });
}

async function resolveConversationHistory(
  actorKey: string,
  parsed: z.infer<typeof askSchema>
): Promise<CrimeGptTurn[]> {
  if (parsed.history && parsed.history.length > 0) {
    return parsed.history;
  }
  if (!parsed.sessionId) return [];
  const { sessions } = await listCrimeGptSessions(actorKey);
  const existing = sessions.find((s) => s.id === parsed.sessionId);
  if (!existing) return [];
  return existing.messages.slice(-10).map((m) => ({
    role: m.role,
    content: m.content.slice(0, 4000),
  }));
}

export async function POST(req: Request) {
  const actor = await requireCrimeGptActor(req);
  if (actor instanceof Response) return actor;
  const actorKey = actor.id || 'cms_developer_admin';

  try {
    const body = await req.json();
    const parsed = postSchema.parse(body);

    if ('action' in parsed && parsed.action === 'create') {
      const session = await createCrimeGptSession(actorKey, parsed.title);
      return jsonNoStore({ session }, 201);
    }

    if ('action' in parsed && parsed.action === 'rerun') {
      return await handleRerunPost(actorKey, parsed);
    }

    const runtime = await resolveFeatureRuntime('crimegpt').catch(() => null);
    if (runtime && !runtime.enabled) {
      return jsonNoStore({ error: 'CrimeGPT is currently disabled in Administrative Management → AI Features.' }, 503);
    }
    if (!runtime?.apiKey && !isCrimeGptConfigured()) {
      return jsonNoStore(
        { error: 'No API key configured for CrimeGPT. Add one in Administrative Management → AI Features or set OPENROUTER_API_KEY in .env.local.' },
        503
      );
    }

    const askInput = parsed as z.infer<typeof askSchema>;
    const history = await resolveConversationHistory(actorKey, askInput);
    const selectedModel = typeof body?.model === "string" && body.model.trim() ? body.model.trim() : undefined;
    const result = await askCrimeGpt(askInput.question, history, { model: selectedModel });
    const saved = await appendCrimeGptTurn(actorKey, {
      sessionId: askInput.sessionId,
      question: askInput.question,
      result,
    });

    return jsonNoStore({
      ...result,
      session: saved.session,
      activeSessionId: saved.lastActiveSessionId,
      userMessageId: saved.userMessage.id,
      assistantMessageId: saved.assistantMessage.id,
    });
  } catch (err) {
    return handleError(err, 'CrimeGPT query failed.');
  }
}

export async function PATCH(req: Request) {
  const actor = await requireCrimeGptActor(req);
  if (actor instanceof Response) return actor;
  const actorKey = actor.id || 'cms_developer_admin';

  try {
    const parsed = patchSchema.parse(await req.json());
    const updated = await updateCrimeGptSession(actorKey, parsed.sessionId, {
      title: parsed.title,
      pinned: parsed.pinned,
      makeActive: parsed.makeActive,
    });
    if (!updated) {
      return jsonNoStore({ error: 'Chat session not found.' }, 404);
    }
    return jsonNoStore(updated);
  } catch (err) {
    return handleError(err, 'Failed to update CrimeGPT session.');
  }
}

export async function DELETE(req: Request) {
  const actor = await requireCrimeGptActor(req);
  if (actor instanceof Response) return actor;
  const actorKey = actor.id || 'cms_developer_admin';

  try {
    const url = new URL(req.url);
    const clearAll = url.searchParams.get('all');
    if (clearAll === '1' || clearAll === 'true') {
      const cleared = await clearCrimeGptSessions(actorKey);
      return jsonNoStore({ cleared: true, ...cleared });
    }

    const sessionId = url.searchParams.get('sessionId')?.trim();
    if (!sessionId) {
      return jsonNoStore({ error: 'sessionId or all=1 query parameter is required.' }, 400);
    }

    const deleted = await deleteCrimeGptSession(actorKey, sessionId);
    if (!deleted.deleted) {
      return jsonNoStore({ error: 'Chat session not found.' }, 404);
    }
    return jsonNoStore(deleted);
  } catch (err) {
    return handleError(err, 'Failed to delete CrimeGPT session.');
  }
}
