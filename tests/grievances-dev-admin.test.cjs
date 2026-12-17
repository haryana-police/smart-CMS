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
function prismaMock(rows = []) {
  const db = new Map(rows.map(row => [row.id, { comments: [], ...row }]));
  const calls = [];
  return {
    calls, db,
    grievance: {
      findMany: async args => { calls.push(['findMany', args]); return [...db.values()].filter(g => !args?.where?.raisedById || g.raisedById === args.where.raisedById); },
      findUnique: async ({ where }) => db.get(where.id) || null,
      update: async ({ where, data }) => {
        const existing = db.get(where.id);
        if (!existing) throw Object.assign(new Error('not found'), { code: 'P2025' });
        calls.push(['update', where.id, data]);
        const next = { ...existing, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) };
        db.set(where.id, next); return next;
      },
      delete: async ({ where }) => { calls.push(['delete', where.id]); db.delete(where.id); return { id: where.id }; },
      create: async ({ data }) => { const row = { id: 'new', createdAt: '2026-01-01', comments: [], ...data }; db.set(row.id, row); return row; },
    },
    grievanceComment: { create: async ({ data }) => { calls.push(['comment', data]); return { id: 'c1', createdAt: '2026-01-01', ...data }; } },
  };
}
function api(user, rows = []) {
  const prisma = prismaMock(rows), files = [];
  const fsMock = { mkdir: async () => {}, writeFile: async (file, value) => files.push({ file, value }), appendFile: async (file, value) => files.push({ file, value }) };
  const load = loader({ 'node:fs/promises': fsMock, '@/lib/apiSecurity': { apiAccess: () => user || Response.json({ error: 'Login required' }, { status: 401 }) }, '@/lib/prisma': { prisma } });
  return { main: load('src/app/api/grievances/route.ts'), item: load('src/app/api/grievances/[id]/route.ts'), prisma, files };
}
const dev = { id: 'cms_developer_admin', role: 'SUPER_ADMIN', name: 'Developer Admin' };
const officer = { id: 'officer1', role: 'SHO', name: 'Officer One' };
const ticket = (patch = {}) => ({ id: 'g1', ticketNumber: 'GRV-2026-1234', title: 'Sync fails', description: 'The complaint sync fails on save.', category: 'TECHNICAL', priority: 'MEDIUM', status: 'open', raisedById: 'officer1', raisedByName: 'Officer One', raisedByRole: 'SHO', createdAt: '2026-01-01', comments: [], ...patch });
const ctx = id => ({ params: Promise.resolve({ id }) });

test('developer admin sees every grievance, plain officers only their own', async () => {
  const rows = [ticket(), ticket({ id: 'g2', raisedById: 'officer2' })];
  const admin = api(dev, rows);
  const adminData = await (await admin.main.GET(new Request('http://localhost/api/grievances'))).json();
  assert.equal(adminData.isDeveloper, true); assert.equal(adminData.grievances.length, 2);

  const own = api(officer, rows);
  const ownData = await (await own.main.GET(new Request('http://localhost/api/grievances'))).json();
  assert.equal(ownData.isDeveloper, false); assert.equal(ownData.grievances.length, 1);
});

test('only the developer admin can edit grievance content', async () => {
  const admin = api(dev, [ticket()]);
  const res = await admin.item.PATCH(new Request('http://localhost/api/grievances/g1', { method: 'PATCH', body: JSON.stringify({ title: 'Renamed title', description: 'Updated description', category: 'OTHER', priority: 'HIGH' }) }), ctx('g1'));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.grievance.title, 'Renamed title'); assert.equal(data.grievance.priority, 'HIGH');

  const plain = api(officer, [ticket()]);
  assert.equal((await plain.item.PATCH(new Request('http://localhost/api/grievances/g1', { method: 'PATCH', body: JSON.stringify({ title: 'Hijacked title' }) }), ctx('g1'))).status, 403);
});

test('developer admin delete backs the row up, logs it and removes it', async () => {
  const admin = api(dev, [ticket()]);
  const res = await admin.item.DELETE(new Request('http://localhost/api/grievances/g1', { method: 'DELETE' }), ctx('g1'));
  const data = await res.json();
  assert.equal(res.status, 200); assert.equal(data.restoreWindowHours, 24);
  const backup = admin.files.find(entry => /backup[\\/]dev-admin[\\/]Grievance[\\/]g1\.json$/.test(entry.file));
  assert.ok(backup, 'grievance row backup written');
  assert.match(backup.value, /GRV-2026-1234/);
  const log = admin.files.find(entry => /audit\.log$/.test(entry.file));
  assert.match(log.value, /"action":"delete-grievance"/);
  assert.equal(admin.prisma.db.has('g1'), false);

  const plain = api(officer, [ticket()]);
  assert.equal((await plain.item.DELETE(new Request('http://localhost/api/grievances/g1', { method: 'DELETE' }), ctx('g1'))).status, 403);
  assert.equal(plain.files.length, 0); assert.equal(plain.prisma.db.has('g1'), true);
});

test('developer admin can comment on another officer\'s ticket', async () => {
  const admin = api(dev, [ticket()]);
  const res = await admin.item.POST(new Request('http://localhost/api/grievances/g1', { method: 'POST', body: JSON.stringify({ body: 'Investigating this.' }) }), ctx('g1'));
  assert.equal(res.status, 201);
  const plain = api(officer, [ticket({ raisedById: 'officer2' })]);
  assert.equal((await plain.item.POST(new Request('http://localhost/api/grievances/g1', { method: 'POST', body: JSON.stringify({ body: 'Fine.' }) }), ctx('g1'))).status, 403);
});
