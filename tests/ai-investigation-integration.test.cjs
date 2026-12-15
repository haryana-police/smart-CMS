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
    Response: globalThis.Response,
    Headers: globalThis.Headers,
    Uint8Array,
    console,
    Date,
    Set,
    Map,
    Error,
    Promise,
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

    const service = loadTsModule('src/services/aiInvestigationService.ts', {
      '@/services/firRepository': {
        readFirRecords: async () => [sampleFir],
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

    // Global launch fails clearly when InvestiQ server is stopped
    process.env.AI_INVESTIGATION_URL = 'http://127.0.0.1:59999';
    await assert.rejects(
      () => service.launchAiInvestigation(authorizedSho),
      (err) => err && err.status === 502 && /not running|could not reach/i.test(err.message)
    );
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

  for (const file of [
    'src/components/layout/Sidebar.tsx',
    'src/components/layout/TopBarModuleSwitcher.tsx',
    'src/app/page.tsx',
    'src/app/fir/[id]/page.tsx',
    'src/app/fir-workspace/page.tsx',
  ]) {
    const content = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.match(content, /openAiInvestigation|AI Investigation|InvestiQ/, `${file} must expose AI Investigation link`);
  }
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
