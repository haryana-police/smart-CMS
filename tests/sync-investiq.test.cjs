const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT_PATH = path.join(ROOT, 'scripts', 'sync-investiq.mjs');

async function loadModule() {
  return import(`${pathToFileURL(SCRIPT_PATH).href}?t=${Date.now()}`);
}

test('parseEnvContent and upsertEnvContent preserve comments, ordering, and unrelated keys', async () => {
  const mod = await loadModule();
  const initial = [
    '# CMS env',
    'POSTGRES_DATABASE_URL=postgresql://cms_test:secret@127.0.0.1:5432/cms_ak',
    'AI_INVESTIGATION_URL=http://127.0.0.1:5175',
    '',
    'GEMINI_API_KEY="abc123"',
  ].join('\n');

  const parsed = mod.parseEnvContent(initial);
  assert.equal(parsed.POSTGRES_DATABASE_URL, 'postgresql://cms_test:secret@127.0.0.1:5432/cms_ak');
  assert.equal(parsed.GEMINI_API_KEY, 'abc123');

  const updated = mod.upsertEnvContent(initial, {
    AI_INVESTIGATION_URL: 'http://host.docker.internal:5175',
    AI_INVESTIGATION_PUBLIC_URL: 'http://112.196.123.220:15175',
    AI_INVESTIGATION_SSO_SECRET: 'a'.repeat(64),
  });

  assert.match(updated, /^# CMS env/m);
  assert.match(updated, /^POSTGRES_DATABASE_URL=postgresql:\/\/cms_test:secret@127\.0\.0\.1:5432\/cms_ak$/m);
  assert.match(updated, /^GEMINI_API_KEY="abc123"$/m);
  assert.match(updated, /^AI_INVESTIGATION_URL=http:\/\/host\.docker\.internal:5175$/m);
  assert.match(updated, /^AI_INVESTIGATION_PUBLIC_URL=http:\/\/112\.196\.123\.220:15175$/m);
  assert.match(updated, new RegExp(`^AI_INVESTIGATION_SSO_SECRET=${'a'.repeat(64)}$`, 'm'));
  assert.equal(updated.endsWith('\n'), true);
});

test('resolveSharedSecret reuses valid secrets, validates explicit secret, or generates 64-char secret', async () => {
  const mod = await loadModule();
  const valid = '0123456789abcdef0123456789abcdef';

  assert.equal(mod.resolveSharedSecret({ explicitSecret: valid, cmsEnv: {}, investiqEnv: {} }), valid);
  assert.throws(
    () => mod.resolveSharedSecret({ explicitSecret: 'too-short', cmsEnv: {}, investiqEnv: {} }),
    /32 characters/i
  );
  assert.equal(
    mod.resolveSharedSecret({ cmsEnv: { AI_INVESTIGATION_SSO_SECRET: valid }, investiqEnv: {} }),
    valid
  );
  assert.equal(
    mod.resolveSharedSecret({ cmsEnv: {}, investiqEnv: { AI_INVESTIGATION_SSO_SECRET: valid } }),
    valid
  );

  const generated = mod.resolveSharedSecret({ cmsEnv: {}, investiqEnv: {} });
  assert.equal(generated.length, 64);
  assert.match(generated, /^[a-f0-9]{64}$/);
});

test('buildSyncPlan configures Docker Test VM bidirectional sync between CMS and AI-Investigation', async () => {
  const mod = await loadModule();
  const cmsDir = '/opt/smart-CMS';
  const investiqDir = '/opt/AI-Investigation';

  const plan = mod.buildSyncPlan({
    mode: 'docker',
    publicUrl: 'http://112.196.123.220:15175/',
    cmsRoot: cmsDir,
    investiqRoot: investiqDir,
    cmsEnv: {
      POSTGRES_DATABASE_URL: 'postgresql://cms_test:pw@host.docker.internal:5432/cms_ak',
      CMS_DEVELOPER_ADMIN_PASSWORD: 'dev-pass-xyz',
      DISABLE_DEMO_LOGIN: 'false',
      GEMINI_API_KEY: 'gem-key',
    },
    investiqEnv: {
      PORT: '5175',
      HOST: '127.0.0.1',
    },
  });

  assert.equal(plan.cmsUpdates.AI_INVESTIGATION_PUBLIC_URL, 'http://112.196.123.220:15175');
  assert.equal(plan.cmsUpdates.AI_INVESTIGATION_URL, 'http://host.docker.internal:5175');
  assert.equal(plan.cmsUpdates.AI_INVESTIGATION_SSO_SECRET.length, 64);
  assert.equal(plan.investiqUpdates.AI_INVESTIGATION_SSO_SECRET, plan.cmsUpdates.AI_INVESTIGATION_SSO_SECRET);
  assert.equal(plan.investiqUpdates.HOST, '0.0.0.0');
  assert.equal(plan.investiqUpdates.PORT, '5175');
  assert.equal(plan.investiqUpdates.SMART_CMS_ROOT, cmsDir);
  assert.equal(plan.investiqUpdates.POSTGRES_DATABASE_URL, 'postgresql://cms_test:pw@127.0.0.1:5432/cms_ak');
  assert.equal(plan.investiqUpdates.CMS_DEVELOPER_ADMIN_PASSWORD, 'dev-pass-xyz');
  assert.equal(plan.investiqUpdates.DISABLE_DEMO_LOGIN, 'false');
  assert.equal(plan.investiqUpdates.INVESTIQ_CMS_ONLY, 'true');
  assert.equal(plan.investiqUpdates.GEMINI_API_KEY, 'gem-key');

  const natPlan = mod.buildSyncPlan({
    mode: 'docker',
    publicUrl: 'http://112.196.123.220:18093/',
    cmsRoot: cmsDir,
    investiqRoot: investiqDir,
    cmsEnv: {},
    investiqEnv: {},
  });
  assert.equal(natPlan.cmsUpdates.AI_INVESTIGATION_PUBLIC_URL, 'http://112.196.123.220:18093');
  assert.equal(natPlan.cmsUpdates.AI_INVESTIGATION_URL, 'http://host.docker.internal:5175');
  assert.equal(natPlan.investiqUpdates.PORT, '5175');
});

test('buildSyncPlan supports local CMS pointing to remote Test VM InvestiQ without touching local InvestiQ', async () => {
  const mod = await loadModule();
  const secret = 'fedcba9876543210fedcba9876543210';

  const plan = mod.buildSyncPlan({
    mode: 'local',
    publicUrl: 'http://112.196.123.220:15175',
    explicitSecret: secret,
    cmsOnly: true,
    cmsRoot: 'C:\\cms\\smart-CMS',
    cmsEnv: {},
    investiqEnv: null,
  });

  assert.equal(plan.cmsUpdates.AI_INVESTIGATION_PUBLIC_URL, 'http://112.196.123.220:15175');
  assert.equal(plan.cmsUpdates.AI_INVESTIGATION_URL, 'http://112.196.123.220:15175');
  assert.equal(plan.cmsUpdates.AI_INVESTIGATION_SSO_SECRET, secret);
  assert.equal(plan.investiqUpdates, null);
});

test('runSyncInvestiq writes both env files and verifies live /api/health endpoint', async () => {
  const mod = await loadModule();
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-investiq-'));
  const cmsDir = path.join(tmpRoot, 'smart-CMS');
  const invDir = path.join(tmpRoot, 'AI-Investigation');
  fs.mkdirSync(cmsDir, { recursive: true });
  fs.mkdirSync(path.join(invDir, 'backend'), { recursive: true });
  fs.writeFileSync(path.join(invDir, 'backend', 'server.js'), '// stub\n');
  fs.writeFileSync(
    path.join(cmsDir, '.env'),
    'POSTGRES_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/cms_ak\nCMS_DEVELOPER_ADMIN_PASSWORD=adminpass\n',
    'utf8'
  );

  const server = http.createServer((req, res) => {
    if (req.url === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    const result = await mod.runSyncInvestiq([
      '--docker',
      '--cms-dir', cmsDir,
      '--investiq-dir', invDir,
      '--public-url', `http://112.196.123.220:${port}`,
      '--server-url', `http://127.0.0.1:${port}`,
    ]);

    assert.equal(result.healthy, true);
    const cmsEnv = mod.parseEnvContent(fs.readFileSync(path.join(cmsDir, '.env'), 'utf8'));
    const invEnv = mod.parseEnvContent(fs.readFileSync(path.join(invDir, 'backend', '.env'), 'utf8'));

    assert.equal(cmsEnv.AI_INVESTIGATION_PUBLIC_URL, `http://112.196.123.220:${port}`);
    assert.equal(cmsEnv.AI_INVESTIGATION_URL, `http://127.0.0.1:${port}`);
    assert.equal(cmsEnv.AI_INVESTIGATION_SSO_SECRET, invEnv.AI_INVESTIGATION_SSO_SECRET);
    assert.equal(invEnv.HOST, '0.0.0.0');
    assert.equal(invEnv.PORT, String(port));
    assert.equal(invEnv.POSTGRES_DATABASE_URL, 'postgresql://postgres@127.0.0.1:5432/cms_ak');
    assert.equal(invEnv.CMS_DEVELOPER_ADMIN_PASSWORD, 'adminpass');
    assert.equal(invEnv.SMART_CMS_ROOT, cmsDir);
    assert.equal(invEnv.INVESTIQ_CMS_ONLY, 'true');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('docker-compose.yml exposes host.docker.internal and deploy/sync-investiq.sh exists with LF endings', () => {
  const compose = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
  assert.match(compose, /host\.docker\.internal:host-gateway/);

  const shPath = path.join(ROOT, 'deploy', 'sync-investiq.sh');
  assert.equal(fs.existsSync(shPath), true, 'deploy/sync-investiq.sh must exist');
  const shContent = fs.readFileSync(shPath, 'utf8');
  assert.equal(shContent.includes('\r\n'), false, 'deploy/sync-investiq.sh must use LF line endings');
  assert.match(shContent, /sync-investiq\.mjs/);
  assert.match(shContent, /docker compose/);
});
