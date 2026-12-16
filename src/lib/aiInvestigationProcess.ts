import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  getInvestigationServerCandidates,
  getInvestigationSsoSecret,
  getInvestigationUrls,
} from '@/lib/aiInvestigationSso';

export class AiInvestigationProcessError extends Error {
  status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = 'AiInvestigationProcessError';
    this.status = status;
  }
}

export interface EnsureAiInvestigationOptions {
  req?: Request;
  serverUrl?: string;
  investiqDir?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

export interface EnsureAiInvestigationResult {
  ok: true;
  serverUrl: string;
  started: boolean;
  pid?: number;
}

const BOOT_TIMEOUT_MS = 15_000;
const HEALTH_PROBE_TIMEOUT_MS = 1_500;
const HEALTH_CACHE_TTL_MS = 10_000;

function getBootPromiseMap(): Map<string, Promise<EnsureAiInvestigationResult>> {
  const g = globalThis as typeof globalThis & {
    __cmsInvestiqBootPromises?: Map<string, Promise<EnsureAiInvestigationResult>>;
  };
  if (!g.__cmsInvestiqBootPromises) {
    g.__cmsInvestiqBootPromises = new Map();
  }
  return g.__cmsInvestiqBootPromises;
}

function getHealthyAtMap(): Map<string, number> {
  const g = globalThis as typeof globalThis & {
    __cmsInvestiqHealthyAt?: Map<string, number>;
  };
  if (!g.__cmsInvestiqHealthyAt) {
    g.__cmsInvestiqHealthyAt = new Map();
  }
  return g.__cmsInvestiqHealthyAt;
}

export function invalidateAiInvestigationHealth(serverUrl?: string): void {
  const map = getHealthyAtMap();
  if (!serverUrl) {
    map.clear();
    return;
  }
  map.delete(serverUrl.replace(/\/+$/, ''));
}

export function isLoopbackHost(hostname: string): boolean {
  const clean = String(hostname || '').trim().toLowerCase();
  return clean === '127.0.0.1' || clean === 'localhost' || clean === '::1' || clean === '[::1]';
}

export function findInvestiqRoot(explicitDir?: string): string | null {
  const candidates = [
    explicitDir,
    process.env.AI_INVESTIGATION_DIR,
    path.resolve(process.cwd(), '..', 'AI-Investigation'),
    '/opt/AI-Investigation',
    '/opt/investiq',
  ].filter((v): v is string => Boolean(v && v.trim()));

  for (const dir of candidates) {
    const resolved = path.resolve(dir);
    if (fs.existsSync(path.join(resolved, 'backend', 'server.js'))) {
      return resolved;
    }
  }
  return null;
}

export async function probeAiHealth(
  baseUrl: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs = HEALTH_PROBE_TIMEOUT_MS
): Promise<boolean> {
  try {
    const res = await fetchFn(`${baseUrl.replace(/\/+$/, '')}/api/health`, {
      method: 'GET',
      cache: 'no-store',
      ...(typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? { signal: AbortSignal.timeout(timeoutMs) }
        : {}),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function buildSpawnEnv(port: string): NodeJS.ProcessEnv {
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: port,
    HOST: '127.0.0.1',
    INVESTIQ_CMS_ONLY: 'true',
    INVESTIQ_ALLOW_STANDALONE_LOGIN: 'false',
    DISABLE_DEMO_LOGIN: 'true',
    SMART_CMS_ROOT: process.cwd(),
  };

  try {
    childEnv.AI_INVESTIGATION_SSO_SECRET = getInvestigationSsoSecret();
  } catch {
    // Allow startup even if caller manages secret externally; SSO routes validate secret cleanly.
  }

  return childEnv;
}

async function spawnAndWaitForHealth(
  serverUrl: string,
  parsed: URL,
  investiqRoot: string,
  timeoutMs: number,
  fetchFn: typeof fetch
): Promise<EnsureAiInvestigationResult> {
  if (await probeAiHealth(serverUrl, fetchFn)) {
    return { ok: true, serverUrl, started: false };
  }

  const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '5175');
  const logPath = path.join(os.tmpdir(), 'smart-cms-investiq.log');
  let logFd: number | null = null;
  let child: ReturnType<typeof spawn>;

  try {
    logFd = fs.openSync(logPath, 'a');
    child = spawn(process.execPath, [path.join(investiqRoot, 'backend', 'server.js')], {
      cwd: investiqRoot,
      env: buildSpawnEnv(port),
      detached: true,
      windowsHide: true,
      stdio: ['ignore', logFd, logFd],
    });
    child.unref();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new AiInvestigationProcessError(
      `Failed to auto-start AI Investigation server from ${investiqRoot}: ${detail}`,
      502
    );
  } finally {
    if (logFd !== null) {
      try {
        fs.closeSync(logFd);
      } catch {
        // Ignore close error
      }
    }
  }

  let exited = false;
  let exitCode: number | null = null;
  child.once('exit', (code) => {
    exited = true;
    exitCode = code;
  });

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probeAiHealth(serverUrl, fetchFn, 1_000)) {
      getHealthyAtMap().set(serverUrl, Date.now());
      return { ok: true, serverUrl, started: true, pid: child.pid };
    }
    if (exited) {
      throw new AiInvestigationProcessError(
        `AI Investigation server exited unexpectedly during startup (code ${exitCode ?? 'unknown'}). Check ${logPath}.`,
        502
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  try {
    if (child.pid) process.kill(child.pid);
  } catch {
    // Ignore cleanup error
  }
  throw new AiInvestigationProcessError(
    `Timed out waiting for AI Investigation server to start at ${serverUrl}. Check ${logPath}.`,
    502
  );
}

export async function ensureAiInvestigationRunning(
  opts: EnsureAiInvestigationOptions = {}
): Promise<EnsureAiInvestigationResult> {
  const fetchFn = opts.fetchFn || fetch;
  const serverUrl = (opts.serverUrl || getInvestigationUrls(opts.req).serverUrl).replace(/\/+$/, '');
  const healthyMap = getHealthyAtMap();

  if (!opts.fetchFn) {
    const lastOk = healthyMap.get(serverUrl) ?? 0;
    if (lastOk > 0 && Date.now() - lastOk < HEALTH_CACHE_TTL_MS) {
      return { ok: true, serverUrl, started: false };
    }
  }

  if (await probeAiHealth(serverUrl, fetchFn)) {
    healthyMap.set(serverUrl, Date.now());
    return { ok: true, serverUrl, started: false };
  }
  healthyMap.delete(serverUrl);

  if (process.env.AI_INVESTIGATION_AUTOSTART === 'false') {
    throw new AiInvestigationProcessError(
      `AI Investigation server is not running at ${serverUrl} (auto-start disabled).`,
      502
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(serverUrl);
  } catch {
    throw new AiInvestigationProcessError(`Invalid AI Investigation server URL: ${serverUrl}`, 500);
  }

  if (!isLoopbackHost(parsed.hostname)) {
    throw new AiInvestigationProcessError(
      `AI Investigation server is not running at ${serverUrl} and cannot be auto-started for non-local host ${parsed.hostname}.`,
      502
    );
  }

  const investiqRoot = findInvestiqRoot(opts.investiqDir);
  if (!investiqRoot) {
    throw new AiInvestigationProcessError(
      `AI Investigation server is not running at ${serverUrl} and local AI-Investigation directory was not found.`,
      502
    );
  }

  const bootMap = getBootPromiseMap();
  const existing = bootMap.get(serverUrl);
  if (existing) {
    return existing;
  }

  const promise = spawnAndWaitForHealth(
    serverUrl,
    parsed,
    investiqRoot,
    opts.timeoutMs ?? BOOT_TIMEOUT_MS,
    fetchFn
  ).finally(() => {
    bootMap.delete(serverUrl);
  });

  bootMap.set(serverUrl, promise);
  return promise;
}

export interface ResolveInvestigationServerOptions extends EnsureAiInvestigationOptions {
  candidateUrls?: string[];
  allowAutostart?: boolean;
}

export async function resolveReachableInvestigationServer(
  opts: ResolveInvestigationServerOptions = {}
): Promise<EnsureAiInvestigationResult> {
  const fetchFn = opts.fetchFn || fetch;
  const hasLocalDir = Boolean(findInvestiqRoot(opts.investiqDir));
  const candidates =
    opts.candidateUrls && opts.candidateUrls.length > 0
      ? opts.candidateUrls.map((u) => u.replace(/\/+$/, ''))
      : opts.serverUrl
        ? [opts.serverUrl.replace(/\/+$/, '')]
        : getInvestigationServerCandidates(opts.req, { hasLocalInvestiqDir: hasLocalDir });

  const healthyMap = getHealthyAtMap();
  if (!opts.fetchFn) {
    const now = Date.now();
    for (const candidate of candidates) {
      const lastOk = healthyMap.get(candidate) ?? 0;
      if (lastOk > 0 && now - lastOk < HEALTH_CACHE_TTL_MS) {
        return { ok: true, serverUrl: candidate, started: false };
      }
    }
  }

  const probeResults = await Promise.all(
    candidates.map(async (candidate) => ({
      candidate,
      ok: await probeAiHealth(candidate, fetchFn, HEALTH_PROBE_TIMEOUT_MS),
    }))
  );
  const firstHit = probeResults.find((r) => r.ok);
  if (firstHit) {
    healthyMap.set(firstHit.candidate, Date.now());
    return { ok: true, serverUrl: firstHit.candidate, started: false };
  }

  if (opts.allowAutostart === false) {
    throw new AiInvestigationProcessError(
      `AI Investigation server is not reachable (${candidates.join(', ')}).`,
      502
    );
  }

  const primary = candidates[0] || getInvestigationUrls(opts.req).serverUrl;
  return ensureAiInvestigationRunning({
    ...opts,
    serverUrl: primary,
  });
}
