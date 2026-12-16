import type { NextRequest } from 'next/server';
import { handleAiInvestigationProxyRequest } from '@/lib/aiInvestigationProxy';

export const runtime = 'nodejs';
export const maxDuration = 120;

type RouteCtx = {
  params: Promise<{ path?: string[] }>;
};

async function proxyHandler(req: NextRequest, context: RouteCtx): Promise<Response> {
  const resolved = await context.params;
  return handleAiInvestigationProxyRequest(req, resolved?.path ?? []);
}

export const GET = proxyHandler;
export const HEAD = proxyHandler;
export const POST = proxyHandler;
export const PUT = proxyHandler;
export const PATCH = proxyHandler;
export const DELETE = proxyHandler;
