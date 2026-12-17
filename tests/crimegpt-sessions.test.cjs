const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

function loadTs(relPath, deps = {}) {
  const src = read(relPath);
  const out = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', out);
  fn(
    mod.exports,
    (id) => (Object.hasOwn(deps, id) ? deps[id] : require(id)),
    mod,
    path.join(ROOT, relPath),
    path.dirname(path.join(ROOT, relPath))
  );
  return mod.exports;
}

function createMemoryRuntimeStore(initial = {}) {
  const files = new Map(Object.entries(initial).map(([k, v]) => [k, structuredClone(v)]));
  return {
    files,
    mock: {
      async readRuntimeJson(file) {
        if (!files.has(file)) {
          const err = new Error(`ENOENT: ${file}`);
          err.code = 'ENOENT';
          throw err;
        }
        return structuredClone(files.get(file));
      },
      async writeRuntimeJson(file, value) {
        files.set(file, structuredClone(value));
      },
    },
  };
}

test('crimeGptSessionStore supports full lifecycle, auto-titling, sorting, delete, clear, and user isolation', async () => {
  const mem = createMemoryRuntimeStore();
  const store = loadTs('src/services/crimeGptSessionStore.ts', {
    'server-only': {},
    '@/lib/runtimeJsonStore': mem.mock,
  });

  // Initial ENOENT returns empty normalized store
  const initial = await store.listCrimeGptSessions('cms_developer_admin');
  assert.deepEqual(initial, { sessions: [], lastActiveSessionId: null });

  // Create session & append turn
  const s1 = await store.createCrimeGptSession('cms_developer_admin');
  assert.ok(s1.id.startsWith('cgpt_'));
  assert.equal(s1.title, 'New CrimeGPT Chat');

  const turn1 = await store.appendCrimeGptTurn('cms_developer_admin', {
    sessionId: s1.id,
    question: '   Station-wise   total FIR count   batao   please   for Panipat district   ',
    result: {
      answer: 'Panipat mein total 3 FIRs hain.',
      sql: 'SELECT "policeStation", COUNT(*) AS total FROM "FIR" GROUP BY "policeStation"',
      rowCount: 1,
      rows: [{ policeStation: 'PS Chandni Bagh', total: 3 }],
      truncated: false,
      cannotAnswer: false,
      model: 'gemini-2.5-flash',
      followUps: ['Breakdown by FIR status dikhao'],
    },
  });

  assert.equal(turn1.session.id, s1.id);
  assert.equal(turn1.session.messages.length, 2);
  assert.equal(turn1.session.messages[0].role, 'user');
  assert.equal(turn1.session.messages[1].role, 'assistant');
  assert.equal(turn1.session.messages[1].sql, 'SELECT "policeStation", COUNT(*) AS total FROM "FIR" GROUP BY "policeStation"');
  assert.ok(turn1.session.title.startsWith('Station-wise total FIR count'), 'Auto-title should normalize spaces');
  assert.ok(turn1.session.title.length <= 59);
  assert.equal(turn1.lastActiveSessionId, s1.id);

  // Create second session (newer)
  await new Promise((r) => setTimeout(r, 15));
  const s2 = await store.createCrimeGptSession('cms_developer_admin', 'SHO Roster');
  assert.equal(s2.title, 'SHO Roster');

  // Unpinned newer s2 comes first
  let listed = await store.listCrimeGptSessions('cms_developer_admin');
  assert.equal(listed.sessions.length, 2);
  assert.equal(listed.sessions[0].id, s2.id);

  // Pin s1 -> s1 moves ahead of newer s2
  const pinnedRes = await store.updateCrimeGptSession('cms_developer_admin', s1.id, {
    pinned: true,
    title: 'Panipat FIR Breakdown',
    makeActive: true,
  });
  assert.ok(pinnedRes);
  assert.equal(pinnedRes.session.pinned, true);
  assert.equal(pinnedRes.session.title, 'Panipat FIR Breakdown');
  assert.equal(pinnedRes.lastActiveSessionId, s1.id);

  listed = await store.listCrimeGptSessions('cms_developer_admin');
  assert.equal(listed.sessions[0].id, s1.id);

  // Re-run row update on assistant message succeeds, on user message returns null
  const badRerun = await store.updateCrimeGptMessageRows('cms_developer_admin', s1.id, turn1.userMessage.id, {
    sql: 'SELECT 1',
    rows: [],
    rowCount: 0,
    truncated: false,
  });
  assert.equal(badRerun, null);

  const goodRerun = await store.updateCrimeGptMessageRows('cms_developer_admin', s1.id, turn1.assistantMessage.id, {
    sql: 'SELECT "policeStation", COUNT(*) AS total FROM "FIR" GROUP BY "policeStation"',
    rows: [{ policeStation: 'PS Chandni Bagh', total: 5 }],
    rowCount: 1,
    truncated: false,
  });
  assert.ok(goodRerun);
  assert.equal(goodRerun.message.rows[0].total, 5);
  assert.ok(goodRerun.message.updatedAt);

  // Isolation & path sanitization check
  const safePath = store.getSessionStorePath('../evil/admin:1');
  assert.ok(safePath.startsWith(path.join(ROOT, 'prisma')));
  assert.doesNotMatch(path.basename(safePath), /\.\.|[/:]/);
  const otherAdmin = await store.listCrimeGptSessions('another_super_admin');
  assert.equal(otherAdmin.sessions.length, 0);

  // Delete s1 -> s2 becomes active fallback
  const delRes = await store.deleteCrimeGptSession('cms_developer_admin', s1.id);
  assert.equal(delRes.deleted, true);
  assert.equal(delRes.sessions.length, 1);
  assert.equal(delRes.lastActiveSessionId, s2.id);

  // Clear all sessions
  const clearRes = await store.clearCrimeGptSessions('cms_developer_admin');
  assert.deepEqual(clearRes, { sessions: [], lastActiveSessionId: null });
});

test('crimeGptSessionStore serializes concurrent writes for same actor without dropping sessions', async () => {
  const mem = createMemoryRuntimeStore();
  let reads = 0;
  const delayedMock = {
    async readRuntimeJson(file) {
      reads += 1;
      await new Promise((r) => setTimeout(r, (reads % 3) * 5));
      return mem.mock.readRuntimeJson(file);
    },
    async writeRuntimeJson(file, value) {
      await new Promise((r) => setTimeout(r, 5));
      return mem.mock.writeRuntimeJson(file, value);
    },
  };
  const store = loadTs('src/services/crimeGptSessionStore.ts', {
    'server-only': {},
    '@/lib/runtimeJsonStore': delayedMock,
  });

  await Promise.all(
    [1, 2, 3, 4].map((n) => store.createCrimeGptSession('cms_developer_admin', `Parallel ${n}`))
  );

  const listed = await store.listCrimeGptSessions('cms_developer_admin');
  assert.equal(listed.sessions.length, 4);
});

test('crimeGptService exports rerunCrimeGptQuery & suggestCrimeGptFollowUps with read-only SQL enforcement', async () => {
  const executedCalls = [];
  const fakePrisma = {
    async $transaction(fn) {
      return fn({
        async $executeRawUnsafe(sql) {
          executedCalls.push(sql);
        },
        async $queryRawUnsafe(sql) {
          executedCalls.push(sql);
          return [{ id: 'FIR-HAR-PNP-CBG-2026-0566', policeStation: 'PS Chandni Bagh', count: 2n }];
        },
      });
    },
  };

  const svc = loadTs('src/services/crimeGptService.ts', {
    'server-only': {},
    '@/lib/prisma': { prisma: fakePrisma },
  });

  assert.throws(() => svc.validateReadOnlySql('DELETE FROM "FIR"'), /Only SELECT/i);
  assert.throws(() => svc.validateReadOnlySql('SELECT "passwordHash" FROM "User"'), /Sensitive credential/i);
  assert.throws(() => svc.validateReadOnlySql('SELECT 1; DROP TABLE "FIR"'), /single SQL statement/i);

  const rerun = await svc.rerunCrimeGptQuery('SELECT "id", "policeStation" FROM "FIR";');
  assert.equal(rerun.sql, 'SELECT "id", "policeStation" FROM "FIR"');
  assert.equal(rerun.rowCount, 1);
  assert.equal(rerun.rows[0].count, '2'); // BigInt serialized cleanly
  assert.ok(executedCalls.some((q) => q.includes('SET LOCAL TRANSACTION READ ONLY')));

  const followUps = svc.suggestCrimeGptFollowUps(
    'Station-wise FIR count batao',
    'SELECT "policeStation", COUNT(*) FROM "FIR" GROUP BY "policeStation"',
    [{ policeStation: 'PS Chandni Bagh', count: 2 }]
  );
  assert.ok(Array.isArray(followUps) && followUps.length >= 2);
});

test('askCrimeGpt survives model 503 + TimeoutError fallback and reuses sticky healthy model', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevModel = process.env.CMS_GEMINI_MODEL;
  const prevFetch = globalThis.fetch;

  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.CMS_GEMINI_MODEL = 'gemini-3.8-flash';

  const calledModels = [];
  globalThis.fetch = async (url) => {
    const m = decodeURIComponent(String(url).match(/models\/([^:]+):generateContent/)?.[1] || '');
    calledModels.push(m);

    if (m === 'gemini-3.8-flash') {
      return new Response(JSON.stringify({ error: { code: 503, message: 'high demand' } }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (m === 'gemini-3.5-flash') {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    }
    if (m === 'gemini-3.5-flash-lite') {
      // First call expects JSON SQL plan; second call expects plain grounded answer
      const isPlanCall = calledModels.filter((x) => x === 'gemini-3.5-flash-lite').length === 1;
      const text = isPlanCall
        ? JSON.stringify({ cannotAnswer: false, sql: 'SELECT count(*)::int AS total FROM "User"', reason: null })
        : 'Database mein total 72 users hain.';
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('Not found', { status: 404 });
  };

  try {
    const fakePrisma = {
      async $transaction(fn) {
        return fn({
          async $executeRawUnsafe() {},
          async $queryRawUnsafe(sql) {
            if (sql.includes('fir_records')) return [{ fir_records: 4045, users: 72 }];
            return [{ total: 72 }];
          },
        });
      },
    };
    const svc = loadTs('src/services/crimeGptService.ts', {
      'server-only': {},
      '@/lib/prisma': { prisma: fakePrisma },
    });

    const result = await svc.askCrimeGpt('Database mein total users kitne hain?');
    assert.equal(result.model, 'gemini-3.5-flash-lite');
    assert.match(result.answer, /72 users/);
    assert.equal(result.rowCount, 1);

    // Call 2 (answer synthesis) must hit sticky healthy gemini-3.5-flash-lite directly first!
    const secondCallStart = calledModels.indexOf('gemini-3.5-flash-lite') + 1;
    assert.equal(calledModels[secondCallStart], 'gemini-3.5-flash-lite');

    // Now simulate sticky model also timing out + CMS_GEMINI_MODEL=gemini-3.5-flash throwing TimeoutError
    process.env.CMS_GEMINI_MODEL = 'gemini-3.5-flash';
    let firstLiteFailed = false;
    globalThis.fetch = async (url) => {
      const m = decodeURIComponent(String(url).match(/models\/([^:]+):generateContent/)?.[1] || '');
      if (m === 'gemini-3.5-flash') {
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'TimeoutError';
        throw err;
      }
      if (m === 'gemini-3.5-flash-lite' && !firstLiteFailed) {
        firstLiteFailed = true;
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'TimeoutError';
        throw err;
      }
      const text =
        m === 'gemini-3.8-flash'
          ? JSON.stringify({ cannotAnswer: false, sql: 'SELECT count(*)::int AS total FROM "User"', reason: null })
          : 'Recovered after timeout.';
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const recovered = await svc.askCrimeGpt('Fallback after timeout');
    assert.equal(recovered.rowCount, 1);
    assert.equal(recovered.model, 'gemini-3.8-flash');
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    if (prevModel === undefined) delete process.env.CMS_GEMINI_MODEL;
    else process.env.CMS_GEMINI_MODEL = prevModel;
  }
});

test('CrimeGPT API route enforces SP/ASP/Developer access and handles GET, POST ask/create/rerun, PATCH, and DELETE', async () => {
  const mem = createMemoryRuntimeStore();
  const storeMod = loadTs('src/services/crimeGptSessionStore.ts', {
    'server-only': {},
    '@/lib/runtimeJsonStore': mem.mock,
  });
  const accessMod = loadTs('src/lib/crimeGptAccess.ts');

  let currentActor = { id: 'io_user_1', role: 'IO', name: 'SI Rajesh' };
  let geminiConfigured = false;
  let askCallCount = 0;

  const route = loadTs('src/app/api/admin/crimegpt/route.ts', {
    '@/lib/apiSecurity': {
      apiAccess: async () => currentActor,
      forbidden: (message = 'Access denied.') => Response.json({ error: message }, { status: 403 }),
    },
    '@/lib/crimeGptAccess': accessMod,
    '@/services/crimeGptService': {
      isCrimeGptConfigured: () => geminiConfigured,
      getCrimeGptModelCandidates: () => ['gemini-2.5-flash'],
      askCrimeGpt: async (question, history) => {
        askCallCount += 1;
        return {
          answer: `Answer(${askCallCount}) for: ${question} [history=${history.length}]`,
          sql: 'SELECT "id", "firNumber", "policeStation" FROM "FIR" LIMIT 10',
          rowCount: 1,
          rows: [{ id: 'FIR-1', firNumber: 'FIR/1/2026', policeStation: 'PS Chandni Bagh' }],
          truncated: false,
          cannotAnswer: false,
          model: 'gemini-2.5-flash',
          followUps: ['Part B cases dikhao'],
        };
      },
      rerunCrimeGptQuery: async (sql) => ({
        sql,
        rowCount: 2,
        rows: [
          { id: 'FIR-1', firNumber: 'FIR/1/2026', policeStation: 'PS Chandni Bagh' },
          { id: 'FIR-2', firNumber: 'FIR/2/2026', policeStation: 'PS City Panipat' },
        ],
        truncated: false,
      }),
    },
    '@/services/crimeGptSessionStore': storeMod,
  });

  // 1. Non-authorized roles (IO, SHO, DSP) blocked across all verbs
  for (const blockedActor of [
    { id: 'io_user_1', role: 'IO', name: 'SI Rajesh' },
    { id: 'sho_1', role: 'SHO', name: 'Insp Anil' },
    { id: 'dsp_1', role: 'DSP_SUBDIV', name: 'DSP Kavita' },
  ]) {
    currentActor = blockedActor;
    for (const [fn, req] of [
      [route.GET, new Request('http://localhost:3000/api/admin/crimegpt')],
      [route.POST, new Request('http://localhost:3000/api/admin/crimegpt', { method: 'POST', body: JSON.stringify({ action: 'create' }) })],
      [route.PATCH, new Request('http://localhost:3000/api/admin/crimegpt', { method: 'PATCH', body: JSON.stringify({ sessionId: 'x', title: 'y' }) })],
      [route.DELETE, new Request('http://localhost:3000/api/admin/crimegpt?all=1', { method: 'DELETE' })],
    ]) {
      const res = await fn(req);
      assert.equal(res.status, 403);
    }
  }

  // 1b. SP and ASP roles are allowed and get isolated session lists
  for (const allowedActor of [
    { id: 'sp_1', role: 'SP_DISTRICT', name: 'SP Panipat' },
    { id: 'asp_1', role: 'ASP_HQ', name: 'ASP HQ' },
  ]) {
    currentActor = allowedActor;
    const roleRes = await route.GET(new Request('http://localhost:3000/api/admin/crimegpt'));
    assert.equal(roleRes.status, 200);
    const roleBody = await roleRes.json();
    assert.deepEqual(roleBody.sessions, []);
  }

  // 2. Developer Admin GET works even when GEMINI_API_KEY is missing
  currentActor = { id: 'cms_developer_admin', role: 'SUPER_ADMIN', name: 'Developer Admin' };
  let res = await route.GET(new Request('http://localhost:3000/api/admin/crimegpt'));
  assert.equal(res.status, 200);
  let body = await res.json();
  assert.equal(body.configured, false);
  assert.deepEqual(body.sessions, []);

  // 3. Create blank session even when Gemini is unconfigured
  res = await route.POST(
    new Request('http://localhost:3000/api/admin/crimegpt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create' }),
    })
  );
  assert.equal(res.status, 201);
  body = await res.json();
  const createdSessionId = body.session.id;

  // 4. Ask returns 503 while Gemini unconfigured
  res = await route.POST(
    new Request('http://localhost:3000/api/admin/crimegpt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Total FIRs?', sessionId: createdSessionId }),
    })
  );
  assert.equal(res.status, 503);

  // 5. Enable Gemini and ask -> saves turns & auto-titles
  geminiConfigured = true;
  res = await route.POST(
    new Request('http://localhost:3000/api/admin/crimegpt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Latest FIRs dikhao', sessionId: createdSessionId }),
    })
  );
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.session.id, createdSessionId);
  assert.equal(body.session.title, 'Latest FIRs dikhao');
  assert.equal(body.session.messages.length, 2);
  const assistantMsgId = body.assistantMessageId;

  // 6. Follow-up question uses persisted session history automatically
  res = await route.POST(
    new Request('http://localhost:3000/api/admin/crimegpt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Aur station details?', sessionId: createdSessionId }),
    })
  );
  assert.equal(res.status, 200);
  body = await res.json();
  assert.match(body.answer, /history=2/);

  // 7. Re-run SQL works EVEN IF Gemini is turned off again
  geminiConfigured = false;
  res = await route.POST(
    new Request('http://localhost:3000/api/admin/crimegpt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'rerun', sessionId: createdSessionId, messageId: assistantMsgId }),
    })
  );
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.message.rowCount, 2);
  assert.equal(body.message.rows.length, 2);

  // 8. PATCH rename & pin
  res = await route.PATCH(
    new Request('http://localhost:3000/api/admin/crimegpt', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: createdSessionId, title: 'Pinned FIRs', pinned: true }),
    })
  );
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.session.title, 'Pinned FIRs');
  assert.equal(body.session.pinned, true);

  // 9. DELETE single session, then create + DELETE ?all=1
  res = await route.DELETE(
    new Request(`http://localhost:3000/api/admin/crimegpt?sessionId=${encodeURIComponent(createdSessionId)}`, {
      method: 'DELETE',
    })
  );
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.deleted, true);
  assert.equal(body.sessions.length, 0);

  await route.POST(
    new Request('http://localhost:3000/api/admin/crimegpt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create', title: 'To clear' }),
    })
  );
  res = await route.DELETE(new Request('http://localhost:3000/api/admin/crimegpt?all=1', { method: 'DELETE' }));
  assert.equal(res.status, 200);
  body = await res.json();
  assert.equal(body.cleared, true);
  assert.equal(body.sessions.length, 0);
});

test('CrimeGPT UI page implements sessions sidebar, persistence, delete controls, table/JSON toggle, CSV, and Suspense', () => {
  const page = read('src/app/admin/crimegpt/page.tsx');
  const sidebar = read('src/components/crimegpt/CrimeGptSessionSidebar.tsx');
  const evidence = read('src/components/crimegpt/CrimeGptEvidencePanel.tsx');
  const combinedUi = `${page}\n${sidebar}\n${evidence}`;

  assert.match(page, /Suspense/, 'Must wrap searchParams consumer in Suspense');
  assert.match(page, /useSearchParams/, 'Must sync active session via URL search params');
  assert.match(page, /localStorage/, 'Must persist fallback active session in localStorage');
  assert.match(page, /mr-16/, 'Must keep right clearance on composer for floating PARTH button');
  assert.match(combinedUi, /New Chat/, 'Must provide New Chat action');
  assert.match(combinedUi, /Clear All/, 'Must provide Clear All action');
  assert.match(combinedUi, /Re-run SQL/, 'Must provide SQL Re-run button');
  assert.match(combinedUi, /Download CSV|CSV/, 'Must provide CSV download');
  assert.match(combinedUi, /Table View|Table/, 'Must provide interactive Table view');
  assert.match(combinedUi, /Raw JSON|JSON/, 'Must provide Raw JSON toggle');
  assert.match(combinedUi, /\/fir\//, 'Must render clickable /fir/ links for FIR results');
});
