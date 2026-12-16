/**
 * Sync smart-CMS and AI-Investigation (InvestiQ) configuration so SSO launch,
 * live FIR/evidence push, and standalone officer parity work cleanly together.
 *
 * Usage:
 *   node scripts/sync-investiq.mjs --docker --public-url http://112.196.123.220:15175
 *   node scripts/sync-investiq.mjs --local --cms-only --public-url http://112.196.123.220:15175 --secret <32+-char>
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_INVESTIQ_PORT = '5175';

/** Validate an http/https URL and strip trailing path slashes. */
export function normalizeUrl(rawUrl, label = 'URL') {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error(`${label} is required and cannot be empty.`);
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${label}: ${trimmed}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${label} must use http:// or https://.`);
  }
  const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

/** Parse KEY=VALUE lines from an env file without mutating process.env. */
export function parseEnvContent(text) {
  const env = {};
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

/** Format an env value safely for .env files. */
function formatEnvLine(key, value) {
  const str = String(value ?? '');
  if (/[\s#"'`]/.test(str)) {
    const escaped = str.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return `${key}="${escaped}"`;
  }
  return `${key}=${str}`;
}

/** Update or append env keys while preserving comments, blank lines, and ordering. */
export function upsertEnvContent(rawText, updates) {
  const eol = String(rawText || '').includes('\r\n') ? '\r\n' : '\n';
  const lines = rawText ? String(rawText).split(/\r?\n/) : [];
  if (lines.length && lines[lines.length - 1] === '') lines.pop();

  const remaining = new Map(Object.entries(updates).filter(([, v]) => v !== undefined));
  const nextLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return line;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) return line;
    const key = trimmed.slice(0, eq).trim();
    if (!remaining.has(key)) return line;
    const val = remaining.get(key);
    remaining.delete(key);
    return formatEnvLine(key, val);
  });

  for (const [key, val] of remaining.entries()) {
    nextLines.push(formatEnvLine(key, val));
  }
  return nextLines.join(eol) + eol;
}

/** Resolve or generate a >=32-char shared HMAC SSO secret. */
export function resolveSharedSecret({ explicitSecret, cmsEnv = {}, investiqEnv = {} } = {}) {
  if (explicitSecret !== undefined && explicitSecret !== '') {
    const trimmed = String(explicitSecret).trim();
    if (trimmed.length < 32) {
      throw new Error('AI_INVESTIGATION_SSO_SECRET must be at least 32 characters long.');
    }
    return trimmed;
  }
  const candidates = [
    cmsEnv.AI_INVESTIGATION_SSO_SECRET,
    cmsEnv.CMS_INVESTIGATION_SSO_SECRET,
    investiqEnv?.AI_INVESTIGATION_SSO_SECRET,
    investiqEnv?.CMS_INVESTIGATION_SSO_SECRET,
  ];
  for (const candidate of candidates) {
    const trimmed = String(candidate || '').trim();
    if (trimmed.length >= 32) return trimmed;
  }
  return crypto.randomBytes(32).toString('hex');
}

/** Extract TCP port from a normalized URL or fallback port string. */
function inferPort(urlStr, fallbackPort = DEFAULT_INVESTIQ_PORT) {
  if (!urlStr) return String(fallbackPort || DEFAULT_INVESTIQ_PORT);
  try {
    const parsed = new URL(urlStr);
    if (parsed.port) return parsed.port;
    return parsed.protocol === 'https:' ? '443' : '80';
  } catch {
    return String(fallbackPort || DEFAULT_INVESTIQ_PORT);
  }
}

/** Rewrite Docker host-gateway alias so host-side InvestiQ reaches PostgreSQL. */
function adaptDbUrlForHost(dbUrl) {
  const raw = String(dbUrl || '').trim();
  if (!raw) return undefined;
  return raw.replace(/(@)host\.docker\.internal(?=[:/])/i, '$1127.0.0.1');
}

/** Determine the server-to-server InvestiQ URL reachable by CMS. */
function resolveServerUrl({ explicitServerUrl, publicUrl, mode, hasInvestiqDir, port }) {
  if (explicitServerUrl) {
    return normalizeUrl(explicitServerUrl, 'server URL');
  }
  if (mode === 'docker') {
    return hasInvestiqDir ? `http://host.docker.internal:${port}` : publicUrl;
  }
  const parsed = new URL(publicUrl);
  const isLoopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  return isLoopback ? `http://127.0.0.1:${port}` : publicUrl;
}

/**
 * Derive the browser-facing smart-CMS origin from the InvestiQ public URL.
 * The Test VM publishes InvestiQ right next to CMS, and app.js walks back to CMS
 * with the same mapping (18093 -> 18091, 8093 -> 8091). Writing this on every
 * sync is what stops a stale host value — such as the retired https :18092 front
 * door — from shadowing deploy/deploy.env and sending the browser to a dead URL.
 */
function resolveCmsPublicUrl({ explicitCmsPublicUrl, publicUrl, mode }) {
  if (explicitCmsPublicUrl) return normalizeUrl(explicitCmsPublicUrl, 'CMS public URL');
  if (mode !== 'docker') return undefined; // a local run already knows the dev origin
  try {
    const parsed = new URL(publicUrl);
    const mappedPort = { '18093': '18091', '15175': '18091', '8093': '8091' }[parsed.port];
    if (!mappedPort) return undefined;
    parsed.port = mappedPort;
    return parsed.origin;
  } catch {
    return undefined;
  }
}

/** Build candidate local ports when Test VM InvestiQ sits behind Proxmox NAT. */
function candidateInvestiqPorts(publicUrl, investiqEnv) {
  const ports = [];
  const push = (p) => {
    const clean = String(p || '').trim();
    if (clean && !ports.includes(clean)) ports.push(clean);
  };
  if (investiqEnv?.PORT) push(investiqEnv.PORT);
  push(DEFAULT_INVESTIQ_PORT);
  const pubPort = inferPort(publicUrl, '');
  if (/^1\d{4}$/.test(pubPort)) push(pubPort.slice(1));
  push('8093');
  if (pubPort) push(pubPort);
  return ports;
}

/** Build the env updates for smart-CMS and (optionally) AI-Investigation. */
export function buildSyncPlan(options) {
  const {
    mode = 'local',
    publicUrl: rawPublicUrl,
    explicitServerUrl,
    explicitSecret,
    explicitCmsPublicUrl,
    explicitBindHost,
    explicitPort,
    cmsOnly = false,
    cmsRoot,
    investiqRoot = null,
    cmsEnv = {},
    investiqEnv = null,
  } = options;

  const publicUrl = normalizeUrl(rawPublicUrl, 'public URL');
  const hasInvestiq = !cmsOnly && Boolean(investiqRoot);
  const port = String(
    explicitPort ||
      (explicitServerUrl ? inferPort(explicitServerUrl) : '') ||
      investiqEnv?.PORT ||
      DEFAULT_INVESTIQ_PORT
  );
  const serverUrl = resolveServerUrl({
    explicitServerUrl,
    publicUrl,
    mode,
    hasInvestiqDir: hasInvestiq,
    port,
  });
  const sharedSecret = resolveSharedSecret({ explicitSecret, cmsEnv, investiqEnv });

  const cmsUpdates = {
    AI_INVESTIGATION_SSO_SECRET: sharedSecret,
    AI_INVESTIGATION_URL: serverUrl,
    AI_INVESTIGATION_PUBLIC_URL: publicUrl,
  };

  if (!hasInvestiq) {
    return { cmsUpdates, investiqUpdates: null };
  }

  const bindHost = explicitBindHost || (mode === 'docker' ? '0.0.0.0' : investiqEnv?.HOST || '127.0.0.1');
  const investiqUpdates = {
    PORT: port,
    HOST: bindHost,
    AI_INVESTIGATION_SSO_SECRET: sharedSecret,
    SMART_CMS_ROOT: cmsRoot,
    INVESTIQ_CMS_ONLY: options.allowStandalone ? 'false' : 'true',
  };

  const adaptedDb = adaptDbUrlForHost(cmsEnv.POSTGRES_DATABASE_URL);
  if (adaptedDb) investiqUpdates.POSTGRES_DATABASE_URL = adaptedDb;
  if (cmsEnv.CMS_DEVELOPER_ADMIN_PASSWORD) {
    investiqUpdates.CMS_DEVELOPER_ADMIN_PASSWORD = cmsEnv.CMS_DEVELOPER_ADMIN_PASSWORD;
  }
  if (cmsEnv.DISABLE_DEMO_LOGIN) {
    investiqUpdates.DISABLE_DEMO_LOGIN = cmsEnv.DISABLE_DEMO_LOGIN;
  }
  if (!investiqEnv?.GEMINI_API_KEY && cmsEnv.GEMINI_API_KEY) {
    investiqUpdates.GEMINI_API_KEY = cmsEnv.GEMINI_API_KEY;
  }

  const cmsPublicUrl = resolveCmsPublicUrl({ explicitCmsPublicUrl, publicUrl, mode });
  if (cmsPublicUrl) {
    investiqUpdates.SMART_CMS_PUBLIC_URL = cmsPublicUrl;
    investiqUpdates.CMS_PUBLIC_URL = cmsPublicUrl;
  }

  return { cmsUpdates, investiqUpdates };
}

/** Parse CLI arguments into an options map. */
export function parseCliArgs(argv) {
  const opts = {
    mode: '',
    cmsOnly: false,
    dryRun: false,
    skipHealth: false,
    requireHealth: false,
  };
  const takeNext = (flag, idx) => {
    if (idx + 1 >= argv.length) throw new Error(`Missing value after ${flag}`);
    return argv[idx + 1];
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--docker' || arg === '--testvm') opts.mode = 'docker';
    else if (arg === '--local') opts.mode = 'local';
    else if (arg === '--cms-only') opts.cmsOnly = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--skip-health') opts.skipHealth = true;
    else if (arg === '--require-health') opts.requireHealth = true;
    else if (arg === '--public-url') opts.publicUrl = takeNext(arg, ++i - 1);
    else if (arg === '--cms-public-url') opts.cmsPublicUrl = takeNext(arg, ++i - 1);
    else if (arg === '--server-url') opts.serverUrl = takeNext(arg, ++i - 1);
    else if (arg === '--secret') opts.secret = takeNext(arg, ++i - 1);
    else if (arg === '--cms-dir') opts.cmsDir = takeNext(arg, ++i - 1);
    else if (arg === '--cms-env') opts.cmsEnvPath = takeNext(arg, ++i - 1);
    else if (arg === '--investiq-dir') opts.investiqDir = takeNext(arg, ++i - 1);
    else if (arg === '--investiq-env') opts.investiqEnvPath = takeNext(arg, ++i - 1);
    else if (arg === '--bind-host') opts.bindHost = takeNext(arg, ++i - 1);
    else if (arg === '--port') opts.port = takeNext(arg, ++i - 1);
    else if (!arg.startsWith('-') && !opts.publicUrl) opts.publicUrl = arg;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

/** Locate AI-Investigation directory if not explicitly disabled. */
function findInvestiqDir(cmsRoot, explicitDir) {
  if (explicitDir) {
    const resolved = path.resolve(explicitDir);
    if (!fs.existsSync(path.join(resolved, 'backend', 'server.js'))) {
      throw new Error(`AI-Investigation backend/server.js not found in ${resolved}`);
    }
    return resolved;
  }
  const candidates = [
    path.resolve(cmsRoot, '..', 'AI-Investigation'),
    '/opt/AI-Investigation',
    '/opt/investiq',
  ];
  return candidates.find((dir) => fs.existsSync(path.join(dir, 'backend', 'server.js'))) || null;
}

/** Read an env file if present, returning both raw text and parsed map. */
function readEnvFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return { raw: '', values: {} };
  const raw = fs.readFileSync(filePath, 'utf8');
  return { raw, values: parseEnvContent(raw) };
}

/** Probe /api/health across candidate URLs with a short timeout. */
async function probeHealth(urls) {
  for (const base of urls) {
    if (!base) continue;
    try {
      const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) return { ok: true, url: base, status: res.status };
    } catch {
      // Try next candidate
    }
  }
  return { ok: false, url: urls[0] || '', status: 0 };
}

/** Execute sync across smart-CMS and AI-Investigation env files. */
export async function runSyncInvestiq(argv = process.argv.slice(2)) {
  const cli = parseCliArgs(argv);
  const cmsRoot = path.resolve(cli.cmsDir || DEFAULT_ROOT);
  const mode =
    cli.mode ||
    (process.platform === 'linux' && fs.existsSync(path.join(cmsRoot, 'docker-compose.yml'))
      ? 'docker'
      : 'local');

  const defaultCmsEnv =
    mode === 'docker' || !fs.existsSync(path.join(cmsRoot, '.env.local'))
      ? path.join(cmsRoot, '.env')
      : path.join(cmsRoot, '.env.local');
  const cmsEnvPath = path.resolve(cli.cmsEnvPath || defaultCmsEnv);
  const cmsState = readEnvFile(cmsEnvPath);

  const investiqRoot = cli.cmsOnly ? null : findInvestiqDir(cmsRoot, cli.investiqDir);
  const investiqEnvPath = investiqRoot
    ? path.resolve(cli.investiqEnvPath || path.join(investiqRoot, 'backend', '.env'))
    : null;
  const investiqState = investiqEnvPath ? readEnvFile(investiqEnvPath) : { raw: '', values: null };

  const publicUrl =
    cli.publicUrl ||
    cmsState.values.AI_INVESTIGATION_PUBLIC_URL ||
    (mode === 'local' ? 'http://112.196.123.220:18093' : '');
  if (!publicUrl) {
    throw new Error('Pass --public-url <URL> (e.g. http://112.196.123.220:15175) for Test VM sync.');
  }

  let detectedPort = cli.port;
  if (!detectedPort && !cli.serverUrl && investiqRoot && !investiqState.values?.PORT && !cli.skipHealth) {
    const candidates = candidateInvestiqPorts(publicUrl, investiqState.values);
    const hit = await probeHealth(candidates.map((p) => `http://127.0.0.1:${p}`));
    if (hit.ok) detectedPort = inferPort(hit.url);
  }

  const plan = buildSyncPlan({
    mode,
    publicUrl,
    explicitServerUrl: cli.serverUrl,
    explicitSecret: cli.secret,
    explicitCmsPublicUrl: cli.cmsPublicUrl,
    explicitBindHost: cli.bindHost,
    explicitPort: detectedPort,
    cmsOnly: cli.cmsOnly,
    cmsRoot,
    investiqRoot,
    cmsEnv: cmsState.values,
    investiqEnv: investiqState.values,
  });

  if (!cli.dryRun) {
    fs.mkdirSync(path.dirname(cmsEnvPath), { recursive: true });
    fs.writeFileSync(cmsEnvPath, upsertEnvContent(cmsState.raw, plan.cmsUpdates), 'utf8');
    if (investiqEnvPath && plan.investiqUpdates) {
      fs.mkdirSync(path.dirname(investiqEnvPath), { recursive: true });
      fs.writeFileSync(investiqEnvPath, upsertEnvContent(investiqState.raw, plan.investiqUpdates), 'utf8');
      if (mode === 'docker' && investiqRoot && !cli.investiqEnvPath) {
        const rootEnvPath = path.join(investiqRoot, '.env');
        if (fs.existsSync(rootEnvPath) || fs.existsSync(path.join(investiqRoot, 'docker-compose.yml'))) {
          const rootState = readEnvFile(rootEnvPath);
          fs.writeFileSync(rootEnvPath, upsertEnvContent(rootState.raw, plan.investiqUpdates), 'utf8');
        }
      }
    }
  }

  let health = { ok: false, skipped: cli.skipHealth, url: plan.cmsUpdates.AI_INVESTIGATION_URL };
  if (!cli.skipHealth) {
    const port = plan.investiqUpdates?.PORT || inferPort(plan.cmsUpdates.AI_INVESTIGATION_URL);
    const candidates = [
      plan.cmsUpdates.AI_INVESTIGATION_URL,
      investiqRoot ? `http://127.0.0.1:${port}` : '',
      plan.cmsUpdates.AI_INVESTIGATION_PUBLIC_URL,
    ];
    health = { ...(await probeHealth(candidates)), skipped: false };
    if (cli.requireHealth && !health.ok) {
      throw new Error(`AI-Investigation health check failed for ${candidates.filter(Boolean).join(', ')}`);
    }
  }

  return {
    mode,
    dryRun: cli.dryRun,
    cmsEnvPath,
    investiqEnvPath,
    cmsUpdates: plan.cmsUpdates,
    investiqUpdates: plan.investiqUpdates,
    healthy: health.ok,
    healthUrl: health.url,
  };
}

function printSummary(result) {
  const tag = result.dryRun ? '[sync-investiq:dry-run]' : '[sync-investiq]';
  console.log(`${tag} mode=${result.mode}`);
  console.log(`${tag} CMS env: ${result.cmsEnvPath}`);
  console.log(`  AI_INVESTIGATION_URL=${result.cmsUpdates.AI_INVESTIGATION_URL}`);
  console.log(`  AI_INVESTIGATION_PUBLIC_URL=${result.cmsUpdates.AI_INVESTIGATION_PUBLIC_URL}`);
  console.log(`  AI_INVESTIGATION_SSO_SECRET=(configured, ${result.cmsUpdates.AI_INVESTIGATION_SSO_SECRET.length} chars)`);

  if (result.investiqEnvPath && result.investiqUpdates) {
    console.log(`${tag} InvestiQ env: ${result.investiqEnvPath}`);
    console.log(`  HOST=${result.investiqUpdates.HOST} PORT=${result.investiqUpdates.PORT}`);
    console.log(`  SMART_CMS_ROOT=${result.investiqUpdates.SMART_CMS_ROOT}`);
    console.log(
      `  SMART_CMS_PUBLIC_URL=${result.investiqUpdates.SMART_CMS_PUBLIC_URL || '(unchanged - set by the host or deploy.env)'}`
    );
    console.log(
      `  POSTGRES_DATABASE_URL=${result.investiqUpdates.POSTGRES_DATABASE_URL ? '(synced)' : '(unchanged)'}`
    );
  } else {
    console.log(`${tag} InvestiQ env: not modified (CMS-only or sibling directory not found)`);
  }

  if (result.healthy) {
    console.log(`${tag} health check OK at ${result.healthUrl}/api/health`);
  } else {
    console.log(`${tag} health check pending (start/restart InvestiQ and verify /api/health)`);
  }
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  runSyncInvestiq()
    .then(printSummary)
    .catch((err) => {
      console.error('[sync-investiq] ERROR:', err instanceof Error ? err.message : err);
      process.exitCode = 1;
    });
}
