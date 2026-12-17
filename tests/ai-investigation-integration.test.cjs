const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const vm = require('node:vm');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');

function loadTsModule(relPath, mocks = {}) {
  const absPath = path.join(ROOT, relPath);
  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  const customRequire = (specifier) => {
    if (specifier in mocks) return mocks[specifier];
    if (specifier.startsWith('@/')) {
      const subPath = path.join('src', specifier.slice(2));
      for (const ext of ['', '.ts', '.tsx', '.js', '.cjs']) {
        const candidate = path.join(ROOT, subPath + ext);
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          if (ext === '.ts' || ext === '.tsx') {
            return loadTsModule(subPath + ext, mocks);
          }
          return require(candidate);
        }
      }
    }
    return require(specifier);
  };

  vm.runInNewContext(transpiled, {
    module: mod,
    exports: mod.exports,
    require: customRequire,
    process,
    Buffer,
    URL,
    URLSearchParams,
    fetch: globalThis.fetch,
    AbortSignal: globalThis.AbortSignal,
    AbortController: globalThis.AbortController,
    Response: globalThis.Response,
    Headers: globalThis.Headers,
    TextEncoder: globalThis.TextEncoder,
    TextDecoder: globalThis.TextDecoder,
    Uint8Array,
    console,
    Date,
    Set,
    Map,
    Error,
    Promise,
    setTimeout,
    clearTimeout,
    globalThis,
  });

  return mod.exports;
}

const TEST_SECRET = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

test('aiInvestigationSso validates URLs, requires configured secret, signs tokens, and maps FIR safely', () => {
  const sso = loadTsModule('src/lib/aiInvestigationSso.ts');

  // Missing secret must throw
  const prevSecret = process.env.AI_INVESTIGATION_SSO_SECRET;
  delete process.env.AI_INVESTIGATION_SSO_SECRET;
  delete process.env.CMS_INVESTIGATION_SSO_SECRET;
  assert.throws(() => sso.getInvestigationSsoSecret(), /AI_INVESTIGATION_SSO_SECRET/i);

  process.env.AI_INVESTIGATION_SSO_SECRET = TEST_SECRET;
  try {
    // URL safety
    assert.equal(sso.validateInvestigationUrl('http://localhost:5175/'), 'http://localhost:5175');
    assert.equal(
      sso.validateInvestigationUrl('https://investiq.police.local:18093'),
      'https://investiq.police.local:18093'
    );
    assert.throws(() => sso.validateInvestigationUrl('javascript:alert(1)'), /http/i);
    assert.throws(() => sso.validateInvestigationUrl('file:///etc/passwd'), /http/i);

    // Request-aware URL resolution: local stays 5175, Test VM (18091 / VM :8092 forwarded host) uses 18093
    const savedEnv = {
      AI_INVESTIGATION_URL: process.env.AI_INVESTIGATION_URL,
      AI_INVESTIGATION_PUBLIC_URL: process.env.AI_INVESTIGATION_PUBLIC_URL,
      NEXT_PUBLIC_AI_INVESTIGATION_URL: process.env.NEXT_PUBLIC_AI_INVESTIGATION_URL,
      CMS_ALLOWED_ORIGINS: process.env.CMS_ALLOWED_ORIGINS,
    };
    delete process.env.AI_INVESTIGATION_URL;
    delete process.env.AI_INVESTIGATION_PUBLIC_URL;
    delete process.env.NEXT_PUBLIC_AI_INVESTIGATION_URL;
    delete process.env.CMS_ALLOWED_ORIGINS;
    try {
      const localUrls = sso.getInvestigationUrls(new Request('http://localhost:3000/api/integrations/ai-investigation/launch'));
      assert.equal(localUrls.publicUrl, 'http://112.196.123.220:18093');
      assert.equal(localUrls.serverUrl, 'http://112.196.123.220:18093');

      const testVmOriginReq = new Request('http://127.0.0.1:8091/api/integrations/ai-investigation/launch', {
        headers: { origin: 'http://112.196.123.220:18091' },
      });
      const testVmUrls = sso.getInvestigationUrls(testVmOriginReq);
      assert.equal(testVmUrls.publicUrl, 'http://112.196.123.220:18093');
      assert.equal(testVmUrls.serverUrl, 'http://112.196.123.220:18093');

      const testVmTlsReq = new Request('http://cms:8091/api/integrations/ai-investigation/launch', {
        headers: { 'x-forwarded-host': '112.196.123.220:8092' },
      });
      const testVmTlsUrls = sso.getInvestigationUrls(testVmTlsReq);
      assert.equal(testVmTlsUrls.publicUrl, 'http://112.196.123.220:18093');

      process.env.AI_INVESTIGATION_PUBLIC_URL = 'http://112.196.123.220:19999';
      process.env.AI_INVESTIGATION_URL = 'http://host.docker.internal:5175';
      const explicitUrls = sso.getInvestigationUrls(testVmOriginReq);
      assert.equal(explicitUrls.publicUrl, 'http://112.196.123.220:19999');
      assert.equal(explicitUrls.serverUrl, 'http://host.docker.internal:5175');

      // Container / TestVM candidate discovery even when default 127.0.0.1:5175 is set in .env
      process.env.AI_INVESTIGATION_URL = 'http://127.0.0.1:5175';
      const vmCandidates = sso.getInvestigationServerCandidates(testVmOriginReq, {
        inContainer: true,
        hasLocalInvestiqDir: false,
      });
      assert.ok(vmCandidates.includes('http://18k-investiq:5175'));
      assert.ok(vmCandidates.includes('http://host.docker.internal:8093'));
      assert.ok(vmCandidates.includes('http://112.196.123.220:18093'));
    } finally {
      for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }

    const user = {
      id: 'usr_sho_ind29',
      pno: 'HRP1001',
      name: 'Insp. Rajesh Kumar',
      rank: 'INSPECTOR',
      rankDisplay: 'Inspector',
      role: 'SHO',
      roleDisplay: 'SHO',
      stationName: 'PS Industrial Sector 29 Panipat',
      stationCode: 'HAR-PNP-IND29',
      unitId: 'HAR-PNP-IND29',
      district: 'PANIPAT',
    };

    const ssoToken = sso.signInvestigationToken(user, 'cms-sso', {
      targetCaseId: 'FIR-HAR-PNP-IND29-2026-0478',
    });
    const [b64, sig] = ssoToken.split('.');
    assert.ok(b64 && sig);
    const expectedSig = crypto.createHmac('sha256', TEST_SECRET).update(b64).digest('base64url');
    assert.equal(sig, expectedSig);
    const payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    assert.equal(payload.purpose, 'cms-sso');
    assert.equal(payload.targetCaseId, 'FIR-HAR-PNP-IND29-2026-0478');
    assert.equal(payload.user.cmsRole, 'SHO');
    assert.ok(payload.jti && payload.exp > payload.iat);

    // Path traversal protection for document resolution
    assert.equal(sso.safePublicRelativePath('/uploads/fir/FIR-HAR-PNP-IND29-2026-0478.pdf')?.endsWith('FIR-HAR-PNP-IND29-2026-0478.pdf'), true);
    assert.equal(sso.safePublicRelativePath('/uploads/../../.env.local'), null);
    assert.equal(sso.safePublicRelativePath('C:\\Windows\\System32\\cmd.exe'), null);

    // FIR mapping includes FIR metadata, persons, documents, and synthesized facts summary
    const mapped = sso.buildInvestigationSyncPayload(
      {
        id: 'FIR-HAR-PNP-IND29-2026-0478',
        firNumber: 'FIR/0478/2026',
        firYear: 2026,
        firDate: '2026-12-06',
        policeStation: 'PS Industrial Sector 29 Panipat',
        district: 'PANIPAT',
        state: 'Haryana',
        status: 'UNDER_INVESTIGATION',
        actsAndSections: 'BNS 127(6)',
        incidentDateFrom: '2026-12-04',
        incidentPlace: 'Manju Colony, Panipat',
        complainantName: 'Subhash',
        complainantMobile: '7037749185',
        complainantAddress: 'Manju Colony, Panipat',
        incidentDetails: 'Missing girl Sania aged 19 years.',
        briefFacts: 'Complainant reported daughter missing.',
        assignedIoId: 'usr_io_141',
        assignedIoName: 'HC Sonu',
        assignedIoPno: '141/PNP',
        accusedList: [{ id: 'a1', name: 'Unknown Suspect', custodyStatus: 'SUSPECT' }],
        caseDiaries: [{ id: 'cd-1', zimniNumber: 1, date: '2026-12-06', time: '18:00', officer: 'HC Sonu', summary: 'Visited spot', details: 'Checked CCTV' }],
        documents: [
          {
            id: 'doc-iif1-2026-0478',
            title: 'IIF-I Copy',
            fileName: 'FIR-HAR-PNP-IND29-2026-0478.pdf',
            category: 'CMS_IIF1',
            fileUrl: '/uploads/fir/FIR-HAR-PNP-IND29-2026-0478.pdf',
            uploadedBy: 'SHO',
            uploadedAt: '2026-12-06',
          },
        ],
      },
      [],
      ROOT
    );
    assert.equal(mapped.caseData.id, 'FIR-HAR-PNP-IND29-2026-0478');
    assert.equal(mapped.caseData.firNumber, 'FIR/0478/2026');
    assert.ok(mapped.caseData.persons.some((p) => p.name === 'Subhash' && p.role === 'Complainant'));
    assert.ok(mapped.caseData.persons.some((p) => p.name === 'Unknown Suspect'));
    assert.ok(mapped.files.some((f) => f.docId === 'doc-iif1-2026-0478'));
    assert.ok(mapped.files.some((f) => f.docId.startsWith('cms-summary-')));
  } finally {
    if (prevSecret === undefined) delete process.env.AI_INVESTIGATION_SSO_SECRET;
    else process.env.AI_INVESTIGATION_SSO_SECRET = prevSecret;
  }
});

test('aiInvestigationService enforces FIR access control, syncs FIR/files, and builds launchUrl', async () => {
  const prevSecret = process.env.AI_INVESTIGATION_SSO_SECRET;
  const prevUrl = process.env.AI_INVESTIGATION_URL;
  const prevPublicUrl = process.env.AI_INVESTIGATION_PUBLIC_URL;
  process.env.AI_INVESTIGATION_SSO_SECRET = TEST_SECRET;

  const receivedSyncs = [];
  const receivedFiles = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks);
      if (req.method === 'GET' && req.url === '/api/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/integrations/cms/sync-fir') {
        const payload = JSON.parse(raw.toString('utf8'));
        receivedSyncs.push({ headers: req.headers, payload });
        const missingDocIds = (payload.caseData.documents || []).map((d) => d.id);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, caseId: payload.caseData.id, missingDocIds }));
        return;
      }
      if (req.method === 'PUT' && req.url.startsWith('/api/integrations/cms/sync-file/')) {
        receivedFiles.push({ url: req.url, headers: req.headers, size: raw.length });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  process.env.AI_INVESTIGATION_URL = `http://127.0.0.1:${port}`;
  process.env.AI_INVESTIGATION_PUBLIC_URL = `http://localhost:${port}`;

  try {
    const sampleFir = {
      id: 'FIR-HAR-PNP-IND29-2026-0478',
      firNumber: 'FIR/0478/2026',
      firYear: 2026,
      firDate: '2026-12-06',
      policeStation: 'PS Industrial Sector 29 Panipat',
      district: 'PANIPAT',
      state: 'Haryana',
      status: 'UNDER_INVESTIGATION',
      actsAndSections: 'BNS 127(6)',
      incidentDateFrom: '2026-12-04',
      incidentPlace: 'Manju Colony',
      complainantName: 'Subhash',
      complainantMobile: '7037749185',
      complainantAddress: 'Manju Colony',
      complainantCity: 'Panipat',
      complainantDistrict: 'PANIPAT',
      complainantGender: 'MALE',
      incidentDetails: 'Detailed FIR text',
      registeredBy: 'SHO',
      daysPending: 1,
      typeOfInformation: 'WRITTEN',
      category: 'GENERAL',
      categoryDisplay: 'General',
      priority: 'NORMAL',
      accusedList: [],
      documents: [
        {
          id: 'doc-inline-txt',
          title: 'Note',
          fileName: 'note.txt',
          category: 'NOTE',
          dataUrl: 'data:text/plain;base64,' + Buffer.from('Hello case note', 'utf8').toString('base64'),
          uploadedBy: 'SHO',
          uploadedAt: '2026-12-06',
        },
      ],
    };

    let readAllCalled = false;
    let readByIdCalledWith = '';
    const service = loadTsModule('src/services/aiInvestigationService.ts', {
      '@/services/firRepository': {
        readFirRecordById: async (id) => {
          readByIdCalledWith = id;
          return id === sampleFir.id ? sampleFir : null;
        },
        readFirRecords: async () => {
          readAllCalled = true;
          return [sampleFir];
        },
      },
      '@/services/processedEvidenceStore': {
        readEvidenceStore: async () => [],
      },
      '@/services/evidenceCaseAccess': {
        canReadCaseEvidence: async () => false,
      },
    });

    const otherStationUser = {
      id: 'usr_sho_other',
      pno: 'HRP9999',
      name: 'Other SHO',
      rank: 'INSPECTOR',
      rankDisplay: 'Inspector',
      role: 'SHO',
      roleDisplay: 'SHO',
      stationName: 'PS Chandni Bagh Panipat',
      stationCode: 'HAR-PNP-CBG',
      district: 'PANIPAT',
    };

    await assert.rejects(
      () => service.launchAiInvestigation(otherStationUser, { firId: sampleFir.id }),
      (err) => err && err.status === 403
    );

    const authorizedSho = {
      ...otherStationUser,
      id: 'usr_sho_ind29',
      pno: 'HRP1001',
      name: 'SHO Sec 29',
      stationName: 'PS Industrial Sector 29 Panipat',
      stationCode: 'HAR-PNP-IND29',
    };

    const result = await service.launchAiInvestigation(authorizedSho, { firId: sampleFir.id });
    assert.equal(readByIdCalledWith, sampleFir.id);
    assert.equal(readAllCalled, false, 'Single-FIR launch must use indexed readFirRecordById instead of full readFirRecords scan');
    assert.equal(result.ok, true);
    assert.equal(result.synced, true);
    assert.equal(result.caseId, sampleFir.id);
    assert.ok(result.syncedDocuments >= 2);
    assert.match(result.launchUrl, new RegExp(`^http://localhost:${port}/#cmsSso=`));
    assert.match(result.launchUrl, new RegExp(`caseId=${sampleFir.id}`));
    assert.equal(receivedSyncs.length, 1);
    assert.ok(receivedSyncs[0].headers['x-cms-sync-token']);
    assert.equal(receivedFiles.length, result.syncedDocuments);

    // Global launch without firId succeeds when InvestiQ /api/health is reachable
    const globalResult = await service.launchAiInvestigation(authorizedSho);
    assert.equal(globalResult.ok, true);
    assert.equal(globalResult.synced, false);

    // Global launch fails clearly when InvestiQ server is stopped and auto-start is disabled
    const prevAuto = process.env.AI_INVESTIGATION_AUTOSTART;
    process.env.AI_INVESTIGATION_AUTOSTART = 'false';
    process.env.AI_INVESTIGATION_URL = 'http://127.0.0.1:59999';
    try {
      await assert.rejects(
        () => service.launchAiInvestigation(authorizedSho),
        (err) => err && err.status === 502 && /not running|could not reach/i.test(err.message)
      );
    } finally {
      if (prevAuto === undefined) delete process.env.AI_INVESTIGATION_AUTOSTART;
      else process.env.AI_INVESTIGATION_AUTOSTART = prevAuto;
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (prevSecret === undefined) delete process.env.AI_INVESTIGATION_SSO_SECRET;
    else process.env.AI_INVESTIGATION_SSO_SECRET = prevSecret;
    if (prevUrl === undefined) delete process.env.AI_INVESTIGATION_URL;
    else process.env.AI_INVESTIGATION_URL = prevUrl;
    if (prevPublicUrl === undefined) delete process.env.AI_INVESTIGATION_PUBLIC_URL;
    else process.env.AI_INVESTIGATION_PUBLIC_URL = prevPublicUrl;
  }
});

test('launch API route enforces auth/origin and UI entry points link to AI Investigation', async () => {
  const route = loadTsModule('src/app/api/integrations/ai-investigation/launch/route.ts', {
    '@/lib/apiSecurity': {
      apiAccess: async (req) => {
        if (req.headers.get('x-test-auth') !== '1') {
          return Response.json({ error: 'Login required.' }, { status: 401 });
        }
        return {
          id: 'usr_1',
          pno: 'HRP1001',
          name: 'Test SHO',
          rank: 'INSPECTOR',
          rankDisplay: 'Inspector',
          role: 'SHO',
          roleDisplay: 'SHO',
          stationName: 'PS Industrial Sector 29 Panipat',
          stationCode: 'HAR-PNP-IND29',
          district: 'PANIPAT',
        };
      },
    },
    '@/services/aiInvestigationService': {
      AiInvestigationError: class AiInvestigationError extends Error {
        constructor(message, status = 500) {
          super(message);
          this.status = status;
        }
      },
      launchAiInvestigation: async () => ({
        ok: true,
        launchUrl: 'http://localhost:5175/#cmsSso=abc',
        embedUrl: '/api/ai-investigation-app/#cmsSso=abc',
        synced: false,
        syncedDocuments: 0,
      }),
    },
  });

  const unauthRes = await route.POST(
    new Request('http://localhost:3000/api/integrations/ai-investigation/launch', {
      method: 'POST',
      body: '{}',
    })
  );
  assert.equal(unauthRes.status, 401);

  const okRes = await route.POST(
    new Request('http://localhost:3000/api/integrations/ai-investigation/launch', {
      method: 'POST',
      headers: { 'x-test-auth': '1', 'content-type': 'application/json' },
      body: JSON.stringify({}),
    })
  );
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.equal(okJson.ok, true);
  assert.equal(okJson.launchUrl, 'http://localhost:5175/#cmsSso=abc');
  assert.equal(okJson.embedUrl, '/api/ai-investigation-app/#cmsSso=abc');

  const openRoutePath = path.join(ROOT, 'src', 'app', 'ai-investigation', 'route.ts');
  assert.equal(fs.existsSync(openRoutePath), true, 'src/app/ai-investigation/route.ts must handle fast direct server-side launch');
  assert.equal(fs.existsSync(path.join(ROOT, 'src', 'app', 'ai-investigation', 'page.tsx')), false, 'intermediate React page.tsx must be removed to avoid double hydration');

  const openRoute = loadTsModule('src/app/ai-investigation/route.ts', {
    '@/lib/serverSession': {
      sessionUser: async (req) =>
        req.headers.get('x-test-auth') === '1'
          ? {
              id: 'usr_1',
              pno: 'HRP1001',
              name: 'Test SHO',
              rank: 'INSPECTOR',
              rankDisplay: 'Inspector',
              role: 'SHO',
              roleDisplay: 'SHO',
              stationName: 'PS Industrial Sector 29 Panipat',
              stationCode: 'HAR-PNP-IND29',
              district: 'PANIPAT',
            }
          : null,
    },
    '@/services/aiInvestigationService': {
      AiInvestigationError: class AiInvestigationError extends Error {
        constructor(message, status = 500) {
          super(message);
          this.status = status;
        }
      },
      launchAiInvestigation: async () => ({
        ok: true,
        launchUrl: 'http://localhost:5175/#cmsSso=abc',
        embedUrl: '/api/ai-investigation-app/index.html#cmsSso=abc',
        synced: false,
        syncedDocuments: 0,
      }),
    },
  });

  const openUnauth = await openRoute.GET(new Request('http://localhost:3000/ai-investigation'));
  assert.equal(openUnauth.status, 307);
  assert.match(openUnauth.headers.get('location') || '', /\/login$/);

  const openAuthed = await openRoute.GET(
    new Request('http://localhost:3000/ai-investigation?firId=FIR-1', { headers: { 'x-test-auth': '1' } })
  );
  assert.equal(openAuthed.status, 307);
  assert.equal(openAuthed.headers.get('location'), '/api/ai-investigation-app/index.html#cmsSso=abc');

  for (const linkFile of [
    'src/components/layout/Sidebar.tsx',
    'src/app/fir-workspace/page.tsx',
  ]) {
    const content = fs.readFileSync(path.join(ROOT, linkFile), 'utf8');
    assert.match(content, /<a[\s\S]*?href=["']\/ai-investigation["']/, `${linkFile} must use direct <a href="/ai-investigation"> without Next <Link> hover prefetch`);
    assert.match(content, /target=["']_blank["']/, `${linkFile} must open AI Investigation in a new tab`);
  }

  const homePageSrc = fs.readFileSync(path.join(ROOT, 'src', 'app', 'page.tsx'), 'utf8');
  assert.doesNotMatch(homePageSrc, /href=["']\/ai-investigation["']/, 'Home module grid must not show AI Investigation card (keep in Sidebar only)');

  for (const actionFile of [
    'src/components/layout/TopBarModuleSwitcher.tsx',
    'src/app/fir/[id]/page.tsx',
    'src/lib/openAiInvestigation.ts',
  ]) {
    const content = fs.readFileSync(path.join(ROOT, actionFile), 'utf8');
    assert.match(content, /openAiInvestigation|\/ai-investigation/, `${actionFile} must trigger AI Investigation`);
  }

  const helperSrc = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'openAiInvestigation.ts'), 'utf8');
  assert.match(helperSrc, /window\.open\s*\([^)]*["_']_blank["']/, 'openAiInvestigation must open in a new tab (_blank)');
});

test('end-to-end live integration with AI-Investigation server syncs real FIR PDF and logs in via SSO', async (t) => {
  const invRoot = path.resolve(ROOT, '..', 'AI-Investigation');
  const invServerPath = path.join(invRoot, 'backend', 'server.js');
  if (!fs.existsSync(invServerPath)) {
    t.skip('Sibling AI-Investigation repo not present');
    return;
  }

  const os = require('node:os');
  const { spawn } = require('node:child_process');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-e2e-inv-'));
  fs.mkdirSync(path.join(tmpDir, 'data'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'uploads'), { recursive: true });
  const port = 5291;

  const child = spawn(process.execPath, ['backend/server.js'], {
    cwd: invRoot,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      INVESTIQ_DATA_DIR: tmpDir,
      AI_INVESTIGATION_SSO_SECRET: TEST_SECRET,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const prevSecret = process.env.AI_INVESTIGATION_SSO_SECRET;
  const prevUrl = process.env.AI_INVESTIGATION_URL;
  const prevPublicUrl = process.env.AI_INVESTIGATION_PUBLIC_URL;
  process.env.AI_INVESTIGATION_SSO_SECRET = TEST_SECRET;
  process.env.AI_INVESTIGATION_URL = `http://127.0.0.1:${port}`;
  process.env.AI_INVESTIGATION_PUBLIC_URL = `http://localhost:${port}`;

  try {
    const deadline = Date.now() + 15_000;
    let healthy = false;
    while (Date.now() < deadline) {
      try {
        const h = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (h.ok) {
          healthy = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(healthy, true, 'AI-Investigation test server must start');

    const firPdfPath = path.join(ROOT, 'public', 'uploads', 'fir', 'FIR-HAR-PNP-IND29-2026-0478.pdf');
    const pdfBytes = fs.readFileSync(firPdfPath);
    const pdfSha = crypto.createHash('sha256').update(pdfBytes).digest('hex');

    const realFir = {
      id: 'FIR-HAR-PNP-IND29-2026-0478',
      firNumber: 'FIR/0478/2026',
      firYear: 2026,
      firDate: '2026-12-06',
      policeStation: 'PS Industrial Sector 29 Panipat',
      district: 'PANIPAT',
      state: 'Haryana',
      status: 'UNDER_INVESTIGATION',
      actsAndSections: 'THE BHARATIYA NYAYA SANHITA (BNS), 2023 127(6)',
      incidentDateFrom: '2026-12-04',
      incidentPlace: 'MANJU COLONY, SECTOR 29 PART-2 PANIPAT',
      complainantName: 'Subhash',
      complainantMobile: '7037749185',
      complainantAddress: 'Manju Colony, Panipat',
      complainantCity: 'Panipat',
      complainantDistrict: 'PANIPAT',
      complainantGender: 'MALE',
      incidentDetails: 'Reported missing daughter Sania aged 19 years.',
      briefFacts: 'Missing person FIR registered at PS Industrial Sector 29 Panipat.',
      assignedIoId: 'usr_io_sonu',
      assignedIoName: 'HC Sonu',
      assignedIoPno: '141/PNP',
      registeredBy: 'SHO',
      daysPending: 5,
      typeOfInformation: 'WRITTEN',
      category: 'GENERAL',
      categoryDisplay: 'General',
      priority: 'NORMAL',
      accusedList: [{ id: 'acc-1', name: 'Unknown1', custodyStatus: 'SUSPECT' }],
      caseDiaries: [{ id: 'cd-1', zimniNumber: 1, date: '2026-12-06', time: '18:30', officer: 'HC Sonu', summary: 'Spot inspection', details: 'Visited Manju Colony' }],
      documents: [
        {
          id: 'doc-iif1-2026-0478',
          title: 'IIF-I FIR/0478/2026',
          fileName: 'FIR-HAR-PNP-IND29-2026-0478.pdf',
          category: 'CMS_IIF1',
          fileUrl: '/uploads/fir/FIR-HAR-PNP-IND29-2026-0478.pdf',
          uploadedBy: 'SHO',
          uploadedAt: '2026-12-06',
        },
      ],
    };

    const service = loadTsModule('src/services/aiInvestigationService.ts', {
      '@/services/firRepository': { readFirRecords: async () => [realFir] },
      '@/services/processedEvidenceStore': { readEvidenceStore: async () => [] },
      '@/services/evidenceCaseAccess': { canReadCaseEvidence: async () => false },
    });

    const shoUser = {
      id: 'usr_sho_ind29',
      pno: 'HRP1001',
      name: 'SHO Sector 29',
      rank: 'INSPECTOR',
      rankDisplay: 'Inspector',
      role: 'SHO',
      roleDisplay: 'SHO',
      stationName: 'PS Industrial Sector 29 Panipat',
      stationCode: 'HAR-PNP-IND29',
      unitId: 'HAR-PNP-IND29',
      district: 'PANIPAT',
    };

    // 1. First launch syncs FIR + real PDF + synthesized summary
    const launch1 = await service.launchAiInvestigation(shoUser, { firId: realFir.id });
    assert.equal(launch1.synced, true);
    assert.equal(launch1.syncedDocuments, 2);

    const hashParams = new URLSearchParams(new URL(launch1.launchUrl).hash.slice(1));
    const ssoToken = hashParams.get('cmsSso');
    assert.ok(ssoToken);
    assert.equal(hashParams.get('caseId'), realFir.id);

    // 2. Exchange SSO token on live InvestiQ server
    const ssoRes = await fetch(`http://127.0.0.1:${port}/api/auth/cms-sso`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: ssoToken }),
    });
    assert.equal(ssoRes.status, 200);
    const ssoJson = await ssoRes.json();
    assert.equal(ssoJson.targetCaseId, realFir.id);

    // 3. Bootstrap sees the FIR and downloads the exact real PDF bytes
    const bootRes = await fetch(`http://127.0.0.1:${port}/api/bootstrap`, {
      headers: { 'X-Auth-Token': ssoJson.token },
    });
    assert.equal(bootRes.status, 200);
    const bootJson = await bootRes.json();
    const syncedCase = bootJson.cases.find((c) => c.id === realFir.id);
    assert.ok(syncedCase, 'Synced FIR must appear in InvestiQ bootstrap');
    assert.equal(syncedCase.firNumber, 'FIR/0478/2026');

    const pdfRes = await fetch(
      `http://127.0.0.1:${port}/api/files/${encodeURIComponent(realFir.id)}/doc-iif1-2026-0478`,
      { headers: { 'X-Auth-Token': ssoJson.token } }
    );
    assert.equal(pdfRes.status, 200);
    const downloadedPdf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(crypto.createHash('sha256').update(downloadedPdf).digest('hex'), pdfSha);

    // 4. Second launch is idempotent and skips re-uploading unchanged files
    const launch2 = await service.launchAiInvestigation(shoUser, { firId: realFir.id });
    assert.equal(launch2.synced, true);
    assert.equal(launch2.syncedDocuments, 0);
  } finally {
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', () => resolve());
      child.kill('SIGTERM');
      setTimeout(resolve, 2500);
    });
    for (let i = 0; i < 5; i++) {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    if (prevSecret === undefined) delete process.env.AI_INVESTIGATION_SSO_SECRET;
    else process.env.AI_INVESTIGATION_SSO_SECRET = prevSecret;
    if (prevUrl === undefined) delete process.env.AI_INVESTIGATION_URL;
    else process.env.AI_INVESTIGATION_URL = prevUrl;
    if (prevPublicUrl === undefined) delete process.env.AI_INVESTIGATION_PUBLIC_URL;
    else process.env.AI_INVESTIGATION_PUBLIC_URL = prevPublicUrl;
  }
});

test('aiInvestigationProcess auto-starts local AI-Investigation in CMS-only mode and probes health', async (t) => {
  const invRoot = path.resolve(ROOT, '..', 'AI-Investigation');
  if (!fs.existsSync(path.join(invRoot, 'backend', 'server.js'))) {
    t.skip('Sibling AI-Investigation repo not present');
    return;
  }

  const net = require('node:net');
  const os = require('node:os');
  const proc = loadTsModule('src/lib/aiInvestigationProcess.ts');

  const freePort = await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
    s.on('error', reject);
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cms-autostart-'));
  fs.mkdirSync(path.join(tmpDir, 'data'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'uploads'), { recursive: true });

  const prevSecret = process.env.AI_INVESTIGATION_SSO_SECRET;
  const prevUrl = process.env.AI_INVESTIGATION_URL;
  const prevAuto = process.env.AI_INVESTIGATION_AUTOSTART;
  const prevDataDir = process.env.INVESTIQ_DATA_DIR;
  process.env.AI_INVESTIGATION_SSO_SECRET = TEST_SECRET;
  process.env.AI_INVESTIGATION_URL = `http://127.0.0.1:${freePort}`;
  process.env.AI_INVESTIGATION_AUTOSTART = 'true';
  process.env.INVESTIQ_DATA_DIR = tmpDir;

  let spawnedPid = null;
  try {
    const res1 = await proc.ensureAiInvestigationRunning({
      serverUrl: `http://127.0.0.1:${freePort}`,
      investiqDir: invRoot,
    });
    assert.equal(res1.ok, true);
    assert.equal(res1.started, true);
    assert.ok(res1.pid > 0);
    spawnedPid = res1.pid;

    const health = await (await fetch(`http://127.0.0.1:${freePort}/api/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.cmsOnly, true);

    const loginRes = await fetch(`http://127.0.0.1:${freePort}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'DEV-ADMIN', password: 'x' }),
    });
    assert.equal(loginRes.status, 403);

    const res2 = await proc.ensureAiInvestigationRunning({
      serverUrl: `http://127.0.0.1:${freePort}`,
      investiqDir: invRoot,
    });
    assert.equal(res2.ok, true);
    assert.equal(res2.started, false);
    assert.equal(typeof proc.invalidateAiInvestigationHealth, 'function');

    // Candidate discovery inside Docker/TestVM resolves reachable 18k-investiq URL cleanly
    const mockHostPortServer = http.createServer((req, res) => {
      if (req.url === '/api/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, cmsOnly: true }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise((resolve) => mockHostPortServer.listen(0, '127.0.0.1', resolve));
    const fallbackPort = mockHostPortServer.address().port;
    try {
      const resolved = await proc.resolveReachableInvestigationServer({
        candidateUrls: ['http://127.0.0.1:59998', `http://127.0.0.1:${fallbackPort}`],
        fetchFn: fetch,
        allowAutostart: false,
      });
      assert.equal(resolved.ok, true);
      assert.equal(resolved.serverUrl, `http://127.0.0.1:${fallbackPort}`);
    } finally {
      await new Promise((resolve) => mockHostPortServer.close(resolve));
    }
  } finally {
    if (spawnedPid) {
      try {
        process.kill(spawnedPid);
      } catch {}
    }
    for (let i = 0; i < 6; i++) {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    if (prevSecret === undefined) delete process.env.AI_INVESTIGATION_SSO_SECRET;
    else process.env.AI_INVESTIGATION_SSO_SECRET = prevSecret;
    if (prevUrl === undefined) delete process.env.AI_INVESTIGATION_URL;
    else process.env.AI_INVESTIGATION_URL = prevUrl;
    if (prevAuto === undefined) delete process.env.AI_INVESTIGATION_AUTOSTART;
    else process.env.AI_INVESTIGATION_AUTOSTART = prevAuto;
    if (prevDataDir === undefined) delete process.env.INVESTIQ_DATA_DIR;
    else process.env.INVESTIQ_DATA_DIR = prevDataDir;
  }
});

test('aiInvestigationProxy enforces CMS auth, origin, traversal safety, streaming, and binary forwarding', async () => {
  const { handleAiInvestigationProxyRequest } = loadTsModule('src/lib/aiInvestigationProxy.ts');
  assert.equal(
    fs.existsSync(path.join(ROOT, 'src', 'app', 'api', 'ai-investigation-app', '[[...path]]', 'route.ts')),
    true,
    'proxy Next.js route.ts must exist'
  );

  const samplePdf = Buffer.from('%PDF-1.4\n%binary\x00\x01\x02\n', 'binary');
  let lastSeenCookie = null;
  const upstream = http.createServer((req, res) => {
    lastSeenCookie = req.headers.cookie || null;
    if (req.url === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, cmsOnly: true }));
      return;
    }
    if (req.url === '/' || req.url === '') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><head></head><body>InvestiQ Embedded</body></html>');
      return;
    }
    if (req.url === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><head></head><body>InvestiQ Index</body></html>');
      return;
    }
    if (req.method === 'POST' && req.url === '/api/auth/cms-sso') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(Buffer.concat(chunks));
      });
      return;
    }
    if (req.url === '/api/ai/analyze') {
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      res.write('{"t":"progress","pct":50}\n');
      res.end('{"t":"done","ok":true}\n');
      return;
    }
    if (req.url === '/api/files/c1/d1') {
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': String(samplePdf.length) });
      res.end(samplePdf);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const upPort = upstream.address().port;
  const upstreamUrl = `http://127.0.0.1:${upPort}`;

  const cmsUser = {
    id: 'usr_sho_ind29',
    pno: 'HRP1001',
    name: 'Test SHO',
    rank: 'INSPECTOR',
    rankDisplay: 'Inspector',
    role: 'SHO',
    roleDisplay: 'SHO',
    stationName: 'PS Industrial Sector 29 Panipat',
    stationCode: 'HAR-PNP-IND29',
    district: 'PANIPAT',
  };

  try {
    const callProxy = (req, pathSegments) =>
      handleAiInvestigationProxyRequest(req, pathSegments, {
        getSessionUser: async (r) => (r.headers.get('x-cms-user') ? cmsUser : null),
        checkSameOrigin: (r) => r.headers.get('origin') === 'http://localhost:3000',
        ensureRunning: async () => ({ serverUrl: upstreamUrl, started: false }),
      });

    // 1. Unauthenticated request blocked with 401
    const rUnauth = await callProxy(
      new Request('http://localhost:3000/api/ai-investigation-app/', { method: 'GET' }),
      []
    );
    assert.equal(rUnauth.status, 401);

    // 2. GET mount root without trailing slash injects <base href="/api/ai-investigation-app/"> without redirect loop
    const rRootNoSlash = await callProxy(
      new Request('http://localhost:3000/api/ai-investigation-app', {
        method: 'GET',
        headers: { 'x-cms-user': '1' },
      }),
      []
    );
    assert.equal(rRootNoSlash.status, 200);
    assert.match(await rRootNoSlash.text(), /<base href="\/api\/ai-investigation-app\/">/);

    // 3. Traversal blocked with 400
    const rTraversal = await callProxy(
      new Request('http://localhost:3000/api/ai-investigation-app/..%2Fbackend/.env', {
        method: 'GET',
        headers: { 'x-cms-user': '1' },
      }),
      ['..', 'backend', '.env']
    );
    assert.equal(rTraversal.status, 400);

    // 4. Authenticated GET index.html returns HTML with SAMEORIGIN header
    const rHtml = await callProxy(
      new Request('http://localhost:3000/api/ai-investigation-app/index.html', {
        method: 'GET',
        headers: { 'x-cms-user': '1', cookie: 'cms_session=secret_cookie' },
      }),
      ['index.html']
    );
    assert.equal(rHtml.status, 200);
    assert.equal(rHtml.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.match(await rHtml.text(), /InvestiQ Index/);

    // 5. Cross-origin POST rejected with 403
    const rCrossOrigin = await callProxy(
      new Request('http://localhost:3000/api/ai-investigation-app/api/auth/cms-sso', {
        method: 'POST',
        headers: { 'x-cms-user': '1', origin: 'https://evil.example' },
        body: JSON.stringify({ token: 't' }),
      }),
      ['api', 'auth', 'cms-sso']
    );
    assert.equal(rCrossOrigin.status, 403);

    // 6. Same-origin POST succeeds and strips CMS cookie header
    const rPost = await callProxy(
      new Request('http://localhost:3000/api/ai-investigation-app/api/auth/cms-sso', {
        method: 'POST',
        headers: {
          'x-cms-user': '1',
          origin: 'http://localhost:3000',
          'content-type': 'application/json',
          cookie: 'cms_session=topsecret',
        },
        body: JSON.stringify({ token: 'sso-xyz' }),
      }),
      ['api', 'auth', 'cms-sso']
    );
    assert.equal(rPost.status, 200);
    assert.equal(lastSeenCookie, null, 'CMS session cookie must never be forwarded to InvestiQ');
    assert.deepEqual(await rPost.json(), { token: 'sso-xyz' });

    // 7. Streaming NDJSON & binary PDF
    const rNdjson = await callProxy(
      new Request('http://localhost:3000/api/ai-investigation-app/api/ai/analyze', {
        method: 'GET',
        headers: { 'x-cms-user': '1' },
      }),
      ['api', 'ai', 'analyze']
    );
    assert.equal(rNdjson.status, 200);
    assert.match(await rNdjson.text(), /"t":"done"/);

    const rPdf = await callProxy(
      new Request('http://localhost:3000/api/ai-investigation-app/api/files/c1/d1', {
        method: 'GET',
        headers: { 'x-cms-user': '1' },
      }),
      ['api', 'files', 'c1', 'd1']
    );
    assert.equal(rPdf.status, 200);
    assert.deepEqual(Buffer.from(await rPdf.arrayBuffer()), samplePdf);
  } finally {
    await new Promise((resolve) => upstream.close(resolve));
  }
});

test('Next.js instrumentation register starts InvestiQ from backend cleanly without failing CMS boot', async () => {
  let called = 0;
  const prevRuntime = process.env.NEXT_RUNTIME;
  const prevHrms = process.env.HRMS_DATABASE_URL;
  const g = globalThis;
  const prevAttempted = g.__investiqAutoStartAttempted;
  delete g.__investiqAutoStartAttempted;
  delete process.env.HRMS_DATABASE_URL;

  const inst = loadTsModule('src/instrumentation.ts', {
    '@/lib/aiInvestigationProcess': {
      resolveReachableInvestigationServer: async () => {
        called += 1;
        throw new Error('non-fatal boot error');
      },
    },
  });

  try {
    process.env.NEXT_RUNTIME = 'edge';
    await inst.register();
    assert.equal(called, 0, 'must skip on non-nodejs runtimes');

    process.env.NEXT_RUNTIME = 'nodejs';
    await assert.doesNotReject(() => inst.register());
    assert.equal(called, 1, 'must invoke resolveReachableInvestigationServer on nodejs server boot');
  } finally {
    if (prevRuntime === undefined) delete process.env.NEXT_RUNTIME;
    else process.env.NEXT_RUNTIME = prevRuntime;
    if (prevHrms === undefined) delete process.env.HRMS_DATABASE_URL;
    else process.env.HRMS_DATABASE_URL = prevHrms;
    if (prevAttempted === undefined) delete g.__investiqAutoStartAttempted;
    else g.__investiqAutoStartAttempted = prevAttempted;
  }
});
