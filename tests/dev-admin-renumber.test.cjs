const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript'), path = require('node:path');
const { test } = require('node:test'), assert = require('node:assert/strict');
function loader(mocks = {}) {
  const cache = new Map();
  function load(file) {
    file = path.resolve(file);
    if (cache.has(file)) return cache.get(file);
    const exports = {}; cache.set(file, exports);
    const ctx = { exports, Date, Intl, Math, Response, Request, URL, Buffer, process, console, setTimeout, clearTimeout, require(n) {
      if (n === 'server-only') return {};
      if (n in mocks) return mocks[n];
      if (n.startsWith('@/')) { if (/\.(cjs|json|js)$/.test(n)) return require(path.resolve('src', n.slice(2))); return load('src/' + n.slice(2) + '.ts'); }
      if (n.startsWith('./') || n.startsWith('../')) { const r = path.resolve(path.dirname(file), n); for (const c of [r + '.ts', r + '.tsx', r + '.json']) if (fs.existsSync(c)) return load(c); return require(r); }
      return require(n);
    } };
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, ctx, { filename: file });
    return exports;
  }
  return load;
}
const dev = { id: 'cms_developer_admin', role: 'SUPER_ADMIN', name: 'Developer Admin' };
const officer = { id: 'sho1', role: 'SHO', name: 'SHO One' };
const fir = (patch = {}) => ({ id: 'f1', firNumber: 'FIR/0001/2026', firYear: 2026, firDate: '2026-01-05', policeStation: 'PS City', district: 'Kurukshetra', ...patch });
const complaint = (patch = {}) => ({ id: 'c1', complaintNumber: 'HAR-KKR-2026-CMP-CTY-0001', policeStation: 'PS City', district: 'Kurukshetra', createdAt: '2026-01-05T10:00:00.000Z', ...patch });

function api(user, { firs = [fir()], complaints = [complaint()], payload = fir() } = {}) {
  const updates = [], files = [];
  const prisma = {
    $queryRawUnsafe: async () => [{ payload }],
    $executeRawUnsafe: async (sql, ...args) => { updates.push({ sql, args }); return 1; },
  };
  const fsMock = { mkdir: async () => {}, writeFile: async (file, value) => files.push({ file, value }), appendFile: async (file, value) => files.push({ file, value }) };
  const load = loader({
    'node:fs/promises': fsMock,
    '@/lib/serverSession': { sessionUser: () => user },
    '@/lib/prisma': { prisma },
    '@/services/firRepository': { readFirRecords: async () => firs },
    '@/services/complaintRepository': { readComplaints: async () => complaints },
  });
  return { route: load('src/app/api/dev-admin/renumber/route.ts'), updates, files };
}
const get = query => new Request('http://localhost/api/dev-admin/renumber?' + query);
const post = body => new Request('http://localhost/api/dev-admin/renumber', { method: 'POST', body: JSON.stringify(body) });

test('only the developer admin can preview or apply a re-number', async () => {
  const plain = api(officer);
  assert.equal((await plain.route.GET(get('module=FIR&id=f1&proposed=FIR/0009/2026'))).status, 403);
  assert.equal((await plain.route.POST(post({ module: 'FIR', id: 'f1', proposed: 'FIR/0009/2026', expectedOld: 'FIR/0001/2026', confirm: true }))).status, 403);
  assert.equal(plain.updates.length, 0);
});

test('preview reports a duplicate number inside the same register', async () => {
  const app = api(dev, { firs: [fir(), fir({ id: 'f2', firNumber: 'FIR/0009/2026' })] });
  const data = await (await app.route.GET(get('module=FIR&id=f1&proposed=FIR/0009/2026'))).json();
  assert.equal(data.conflicts.length, 1);
  assert.equal(data.conflicts[0].id, 'f2');
});

test('a number from the wrong year is rejected before it can be applied', async () => {
  const app = api(dev);
  const data = await (await app.route.GET(get('module=FIR&id=f1&proposed=FIR/0005/2025'))).json();
  assert.match(data.error, /2025/);
  const response = await app.route.POST(post({ module: 'FIR', id: 'f1', proposed: 'FIR/0005/2025', expectedOld: 'FIR/0001/2026', confirm: true }));
  assert.equal(response.status, 400);
});

test('apply needs an explicit confirm and a matching previous number', async () => {
  const app = api(dev);
  assert.equal((await app.route.POST(post({ module: 'FIR', id: 'f1', proposed: 'FIR/0009/2026', expectedOld: 'FIR/0001/2026' }))).status, 400);
  assert.equal((await app.route.POST(post({ module: 'FIR', id: 'f1', proposed: 'FIR/0009/2026', expectedOld: 'FIR/0002/2026', confirm: true }))).status, 409);
  assert.equal(app.updates.length, 0);
});

test('apply rewrites the payload, the linked register and keeps a backup', async () => {
  const app = api(dev);
  const data = await (await app.route.POST(post({ module: 'FIR', id: 'f1', proposed: 'FIR/0009/2026', expectedOld: 'FIR/0001/2026', confirm: true }))).json();
  assert.equal(data.ok, true); assert.equal(data.after, 'FIR/0009/2026'); assert.equal(data.restoreWindowHours, 24);
  assert.equal(app.updates.length, 2);
  assert.match(app.updates[0].sql, /UPDATE "FirRecord"/);
  assert.match(app.updates[1].sql, /ComplaintRecord/);
  const backup = app.files.find(entry => /Renumber[\\/]FirRecord-f1\.json$/.test(entry.file));
  assert.ok(backup); assert.match(backup.value, /FIR\/0001\/2026/);
  assert.match(app.files.find(entry => /audit\.log$/.test(entry.file)).value, /renumber-record/);
});

test('complaint preview validates the register format and year', async () => {
  const app = api(dev);
  assert.match((await (await app.route.GET(get('module=COMPLAINT&id=c1&proposed=CMP-1'))).json()).error, /HAR-/);
  const good = await (await app.route.GET(get('module=COMPLAINT&id=c1&proposed=HAR-KKR-2026-CMP-CTY-0002'))).json();
  assert.equal(good.before, 'HAR-KKR-2026-CMP-CTY-0001');
  assert.equal(good.conflicts.length, 0);
});
