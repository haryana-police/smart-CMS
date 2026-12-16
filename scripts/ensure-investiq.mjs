/**
 * Ensure local sibling AI-Investigation (InvestiQ) backend is running before
 * `next dev` / `next start` starts, locked strictly to CMS-only mode.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadEnv } from './load-env.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
loadEnv(ROOT);

if (process.env.AI_INVESTIGATION_AUTOSTART === 'false') {
  process.exit(0);
}

const candidates = [
  process.env.AI_INVESTIGATION_DIR,
  path.resolve(ROOT, '..', 'AI-Investigation'),
  '/opt/AI-Investigation',
  '/opt/investiq',
].filter(Boolean);

const investiqDir = candidates.find((dir) => fs.existsSync(path.join(dir, 'backend', 'server.js')));
if (!investiqDir) {
  console.log('[ensure-investiq] Sibling AI-Investigation repo not found — skipping local autostart.');
  process.exit(0);
}

const serverUrl = (process.env.AI_INVESTIGATION_URL || 'http://112.196.123.220:18093').replace(/\/+$/, '');
let parsed;
try {
  parsed = new URL(serverUrl);
} catch {
  console.warn(`[ensure-investiq] Invalid AI_INVESTIGATION_URL: ${serverUrl}`);
  process.exit(0);
}

if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(parsed.hostname.toLowerCase())) {
  console.log(`[ensure-investiq] Remote target (${serverUrl}) — skipping local spawn.`);
  process.exit(0);
}

async function isHealthy() {
  try {
    const res = await fetch(`${serverUrl}/api/health`, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

if (await isHealthy()) {
  console.log(`[ensure-investiq] AI-Investigation already running at ${serverUrl}`);
  process.exit(0);
}

const port = parsed.port || '5175';
const logPath = path.join(os.tmpdir(), 'smart-cms-investiq.log');
const logFd = fs.openSync(logPath, 'a');

const child = spawn(process.execPath, [path.join(investiqDir, 'backend', 'server.js')], {
  cwd: investiqDir,
  detached: true,
  windowsHide: true,
  stdio: ['ignore', logFd, logFd],
  env: {
    ...process.env,
    PORT: port,
    HOST: '127.0.0.1',
    INVESTIQ_CMS_ONLY: 'true',
    INVESTIQ_ALLOW_STANDALONE_LOGIN: 'false',
    DISABLE_DEMO_LOGIN: 'true',
    SMART_CMS_ROOT: ROOT,
  },
});
child.unref();
try {
  fs.closeSync(logFd);
} catch {}

let exited = false;
child.once('exit', (code) => {
  exited = true;
  console.warn(`[ensure-investiq] AI-Investigation exited prematurely (code ${code}). Check ${logPath}`);
});

const deadline = Date.now() + 15_000;
while (Date.now() < deadline) {
  if (await isHealthy()) {
    console.log(`[ensure-investiq] Started AI-Investigation in CMS-only mode at ${serverUrl} (pid ${child.pid})`);
    process.exit(0);
  }
  if (exited) break;
  await new Promise((resolve) => setTimeout(resolve, 150));
}

console.warn(`[ensure-investiq] AI-Investigation did not report healthy within 15s (smart-CMS will retry on demand).`);
