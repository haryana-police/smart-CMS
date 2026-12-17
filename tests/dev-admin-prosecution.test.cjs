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
const iifViiPath = id => path.join(process.cwd(), 'prisma', 'iif-vii', require('node:crypto').createHash('sha256').update(id).digest('hex') + '.json');

function api(user, { iifVi = null, store = {}, rawRows = [], } = {}) {
  const removed = [], written = [], files = [], sql = [];
  const runtime = {
    readRuntimeJson: async file => { if (file in store) return store[file]; throw Object.assign(new Error('missing'), { code: 'ENOENT' }); },
    writeRuntimeJson: async (file, value) => { written.push({ file, value }); store[file] = value; },
    removeRuntimeJson: async file => { removed.push(file); delete store[file]; },
  };
  const prisma = {
    $queryRawUnsafe: async () => rawRows,
    $executeRawUnsafe: async (statement, ...args) => { sql.push({ statement, args }); return 1; },
    $transaction: async statements => Promise.all(statements),
  };
  const load = loader({
    'node:fs/promises': { mkdir: async () => {}, writeFile: async (file, value) => files.push({ file, value }), appendFile: async (file, value) => files.push({ file, value }) },
    '@/lib/serverSession': { sessionUser: () => user },
    '@/lib/prisma': { prisma },
    '@/lib/runtimeJsonStore': runtime,
    '@/services/iifViRepository': { iifViRecordPath: id => path.join(process.cwd(), 'prisma', 'iif-vi', id + '.json'), readIifViRecord: async () => iifVi },
  });
  return { route: load('src/app/api/dev-admin/prosecution/route.ts'), removed, written, files, sql, store };
}
const del = query => new Request('http://localhost/api/dev-admin/prosecution?' + query, { method: 'DELETE' });

test('only the developer admin can delete prosecution rows', async () => {
  const plain = api(officer, { iifVi: { id: 'f1' } });
  assert.equal((await plain.route.DELETE(del('kind=iif-vi&firId=f1'))).status, 403);
  assert.equal(plain.removed.length, 0);
});

test('IIF-VI delete backs up the saved record and removes the store row', async () => {
  const app = api(dev, { iifVi: { assign: { entries: [] } } });
  const data = await (await app.route.DELETE(del('kind=iif-vi&firId=f1'))).json();
  assert.equal(data.restoreWindowHours, 24);
  assert.equal(app.removed.length, 1);
  assert.match(app.files.find(entry => /Prosecution[\\/]IIF-VI-f1\.json$/.test(entry.file)).value, /assign/);
});

test('IIF-VII delete removes one appeal and keeps the rest', async () => {
  const file = iifViiPath('f1');
  const app = api(dev, { store: { [file]: [{ id: 'a1' }, { id: 'a2' }] } });
  const data = await (await app.route.DELETE(del('kind=iif-vii&firId=f1&appealId=a1'))).json();
  assert.equal(data.deleted, 1);
  assert.deepEqual(app.store[file].map(a => a.id), ['a2']);
});

test('IIF-VII delete of the last appeal removes the store row', async () => {
  const file = iifViiPath('f1');
  const app = api(dev, { store: { [file]: [{ id: 'a1' }] } });
  await app.route.DELETE(del('kind=iif-vii&firId=f1&appealId=a1'));
  assert.equal(file in app.store, false);
  assert.equal(app.removed.length, 1);
});

test('saved court affidavit delete is backed up and removed', async () => {
  // Any hashed affidavit path resolves to the same saved document.
  const store = new Proxy({}, { has: () => true, get: () => ({ kind: 'bail', record: { id: 'c1' } }) });
  const app = api(dev, { store });
  const data = await (await app.route.DELETE(del('kind=affidavit&ownerId=u1&docKind=bail&id=c1'))).json();
  assert.equal(data.ok, true);
  assert.match(app.files.find(entry => /Prosecution[\\/]Affidavit-bail-c1\.json$/.test(entry.file)).value, /c1/);
});

test('scrutiny delete removes the row and writes the document event', async () => {
  const app = api(dev, { rawRows: [{ payload: { id: 's1' } }] });
  const data = await (await app.route.DELETE(del('kind=scrutiny&id=s1'))).json();
  assert.equal(data.restoreWindowHours, 24);
  assert.ok(app.sql.some(entry => /DELETE FROM "ScrutinyRecord"/.test(entry.statement)));
  assert.ok(app.sql.some(entry => /CaseDocumentEvent/.test(entry.statement)));
});
