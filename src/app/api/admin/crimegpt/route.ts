import { z } from 'zod';
import { apiAccess, forbidden } from '@/lib/apiSecurity';
import {
  askCrimeGpt,
  getCrimeGptModelCandidates,
  isCrimeGptConfigured,
} from '@/services/crimeGptService';
import { canUseCrimeGpt } from '@/lib/crimeGptAccess';

export const runtime = 'nodejs';
export const maxDuration = 60;

const requestSchema = z.object({
  question: z.string().trim().min(1, 'Question is required.').max(2000),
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

export async function GET(req: Request) {
  const actor = await apiAccess(req);
  if (actor instanceof Response) return actor;
  if (!canUseCrimeGpt(actor)) {
    return forbidden('CrimeGPT is available to the SP, ASP and Developer Administrator only.');
  }

  return Response.json(
    {
      configured: isCrimeGptConfigured(),
      models: getCrimeGptModelCandidates(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: Request) {
  const actor = await apiAccess(req);
  if (actor instanceof Response) return actor;
  if (!canUseCrimeGpt(actor)) {
    return forbidden('CrimeGPT is available to the SP, ASP and Developer Administrator only.');
  }

  if (!isCrimeGptConfigured()) {
    return Response.json(
      { error: 'GEMINI_API_KEY is not configured in .env.local.' },
      { status: 503 }
    );
  }

  try {
    const parsed = requestSchema.parse(await req.json());
    const result = await askCrimeGpt(parsed.question, parsed.history ?? []);
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: err.issues[0]?.message || 'Invalid CrimeGPT request.' },
        { status: 400 }
      );
    }
    const message = err instanceof Error ? err.message : 'CrimeGPT query failed.';
    return Response.json({ error: message }, { status: 500 });
  }
}
