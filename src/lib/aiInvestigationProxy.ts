import type { UserSession } from '@/types';
import {
  invalidateAiInvestigationHealth,
  probeAiHealth,
  ensureAiInvestigationRunning,
} from '@/lib/aiInvestigationProcess';
import { getInvestigationUrls } from '@/lib/aiInvestigationSso';
import { sameOrigin, sessionPrincipal, sessionUser } from '@/lib/serverSession';

export const AI_INVESTIGATION_PROXY_MOUNT = '/api/ai-investigation-app';

const STATIC_ASSET_PREFIXES = new Set([
  'js',
  'css',
  'assets',
  'node_modules',
  'favicon.ico',
]);

const ALLOWED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'content-type',
  'if-modified-since',
  'if-none-match',
  'range',
  'x-auth-token',
  'x-cms-sync-token',
];

const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  'connection',
  'content-encoding',
  'content-security-policy',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'x-frame-options',
]);

export interface AiInvestigationProxyDeps {
  getSessionUser?: (req: Request) => Promise<UserSession | null>;
  checkSameOrigin?: (req: Request) => boolean;
  ensureRunning?: (req: Request) => Promise<{ serverUrl: string; started?: boolean }>;
  fetchFn?: typeof fetch;
}

function hasUnsafePath(urlObj: URL, pathSegments: string[]): boolean {
  const afterMount = urlObj.pathname.slice(AI_INVESTIGATION_PROXY_MOUNT.length);
  if (/%2e%2e/i.test(afterMount) || /\\/.test(afterMount) || afterMount.includes('\0')) {
    return true;
  }

  for (const seg of pathSegments) {
    const raw = String(seg ?? '');
    if (!raw || raw === '.' || raw === '..' || raw.includes('/') || raw.includes('\\') || raw.includes('\0')) {
      return true;
    }
    try {
      const decoded = decodeURIComponent(raw);
      if (decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\') || decoded.includes('\0')) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

export async function handleAiInvestigationProxyRequest(
  req: Request,
  pathSegments: string[] = [],
  deps: AiInvestigationProxyDeps = {}
): Promise<Response> {
  const method = req.method.toUpperCase();
  const isStaticAsset =
    (method === 'GET' || method === 'HEAD') &&
    pathSegments.length > 0 &&
    STATIC_ASSET_PREFIXES.has(pathSegments[0]);

  if (deps.getSessionUser) {
    const user = await deps.getSessionUser(req);
    if (!user) {
      return Response.json(
        { error: 'Unauthorized: please sign in to smart-CMS.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  } else if (isStaticAsset) {
    // Avoid a full PostgreSQL user lookup per JS/CSS/PNG asset while preserving HMAC session verification.
    const principal = await sessionPrincipal(req);
    if (!principal) {
      return Response.json(
        { error: 'Unauthorized: please sign in to smart-CMS.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  } else {
    const user = await sessionUser(req);
    if (!user) {
      return Response.json(
        { error: 'Unauthorized: please sign in to smart-CMS.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const isSameOrigin = deps.checkSameOrigin ?? sameOrigin;
    if (!isSameOrigin(req)) {
      return Response.json(
        { error: 'Forbidden: cross-origin request rejected.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  const urlObj = new URL(req.url);
  if (hasUnsafePath(urlObj, pathSegments)) {
    return Response.json(
      { error: 'Invalid AI Investigation asset or API path.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let serverUrl: string;
  try {
    if (deps.ensureRunning) {
      ({ serverUrl } = await deps.ensureRunning(req));
    } else {
      ({ serverUrl } = getInvestigationUrls(req));
      try {
        await ensureAiInvestigationRunning({ req, serverUrl });
      } catch (err) {
        // Check if Docker host fallback serverUrl is already running before failing.
        if (err instanceof Error && !serverUrl.includes('host.docker.internal')) {
          throw err;
        }
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AI Investigation backend is unavailable.';
    return Response.json({ error: message }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }

  const cleanUpstream = serverUrl.replace(/\/+$/, '');
  const encodedPath = pathSegments.map((s) => encodeURIComponent(s)).join('/');
  const targetUrl = `${cleanUpstream}/${encodedPath}${urlObj.search}`;

  const forwardHeaders = new Headers();
  for (const key of ALLOWED_REQUEST_HEADERS) {
    const val = req.headers.get(key);
    if (val) forwardHeaders.set(key, val);
  }
  forwardHeaders.set('accept-encoding', 'identity');

  let requestBody: BodyInit | undefined;
  if (method !== 'GET' && method !== 'HEAD') {
    const rawBuf = await req.arrayBuffer();
    if (rawBuf.byteLength > 0) {
      requestBody = new Uint8Array(rawBuf);
    }
  }

  const fetchFn = deps.fetchFn ?? fetch;
  let upstreamRes: Response;
  try {
    upstreamRes = await fetchFn(targetUrl, {
      method,
      headers: forwardHeaders,
      body: requestBody,
      redirect: 'manual',
    });
  } catch (error) {
    if (!deps.ensureRunning) {
      invalidateAiInvestigationHealth(serverUrl);
      try {
        await ensureAiInvestigationRunning({ req, serverUrl });
        if (await probeAiHealth(serverUrl)) {
          upstreamRes = await fetchFn(targetUrl, {
            method,
            headers: forwardHeaders,
            body: requestBody,
            redirect: 'manual',
          });
        } else {
          throw error;
        }
      } catch (retryError) {
        const detail = retryError instanceof Error ? retryError.message : String(retryError);
        return Response.json(
          { error: `Failed to reach AI Investigation backend (${detail}).` },
          { status: 502, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    } else {
      const detail = error instanceof Error ? error.message : String(error);
      return Response.json(
        { error: `Failed to reach AI Investigation backend (${detail}).` },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  const respHeaders = new Headers();
  const wasCompressed = upstreamRes.headers.has('content-encoding');
  upstreamRes.headers.forEach((val, key) => {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP_RESPONSE_HEADERS.has(lower)) return;
    if (wasCompressed && lower === 'content-length') return;
    respHeaders.set(key, val);
  });
  respHeaders.set('x-frame-options', 'SAMEORIGIN');

  const contentType = respHeaders.get('content-type') || '';
  if (method === 'GET' && pathSegments.length === 0 && /text\/html/i.test(contentType)) {
    const html = await upstreamRes.text();
    const withBase = /<base\s/i.test(html)
      ? html
      : html.replace(/<head([^>]*)>/i, `<head$1><base href="${AI_INVESTIGATION_PROXY_MOUNT}/">`);
    respHeaders.delete('content-length');
    return new Response(withBase, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: respHeaders,
    });
  }

  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers: respHeaders,
  });
}
