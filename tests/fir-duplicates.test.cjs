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
const dups = loader()('src/lib/firDuplicates.ts');

const fir = (patch = {}) => ({
  id: 'fir_pnp_cyb_2024_0197', firNumber: 'FIR/0197/2024', firYear: 2024, firDate: '2024-11-08',
  policeStation: 'PS Cyber Crime Panipat', district: 'Panipat', documents: [], reports: [], ...patch,
});

test('station fingerprints make legacy codes and display names agree', () => {
  assert.equal(dups.stationFingerprint('PS Chandni Bagh Panipat'), 'CBG');
  assert.equal(dups.stationFingerprint('ps_pnp_chandni_bagh'), 'CBG');
  assert.equal(dups.stationFingerprint('PS Cyber Crime Panipat'), 'CYB');
  assert.equal(dups.stationFingerprint('ps_pnp_cyb_2024_0068'), 'CYB');
  assert.equal(dups.stationFingerprint('PS Industrial Sector 29 Panipat'), 'S29');
  assert.equal(dups.stationFingerprint('ps_pnp_s29_2024_0133'), 'S29');
  assert.notEqual(dups.stationFingerprint('PS Cyber Crime Panipat'), dups.stationFingerprint('PS Industrial Sector 29 Panipat'));
});

test('register keys ignore number formatting but keep station and year apart', () => {
  assert.equal(dups.firRegisterKey(fir()), dups.firRegisterKey(fir({ id: 'FIR-HAR-PNP-CYBER-2024-0197' })));
  assert.equal(dups.firRegisterKey(fir({ firNumber: 'FIR-197-2024' })), 'CYB|2024|197');
  assert.notEqual(dups.firRegisterKey(fir()), dups.firRegisterKey(fir({ policeStation: 'PS Industrial Sector 29 Panipat' })));
  assert.notEqual(dups.firRegisterKey(fir()), dups.firRegisterKey(fir({ firNumber: 'FIR/0197/2025', firYear: 2025, firDate: '2025-11-08' })));
  assert.equal(dups.firRegisterKey({ firNumber: '', firYear: 2024 }), '');
});

test('zero FIRs keep a separate register key from the regular FIR with the same serial', () => {
  const regular = fir({ firNumber: 'FIR/0001/2024' });
  const zero = fir({ firNumber: 'ZERO FIR/0001/2024', id: 'FIR-HAR-PNP-CBG-2024-ZERO-0001', policeStation: 'PS Chandni Bagh Panipat' });
  assert.equal(dups.firRegisterKey(regular), 'CYB|2024|1');
  assert.equal(dups.firRegisterKey(zero), 'CBG|2024|ZERO|1');
  assert.notEqual(dups.firRegisterKey(zero), dups.firRegisterKey(regular));
});

test('dedupe keeps a zero FIR beside the regular FIR and still collapses duplicate zero FIRs', () => {
  const regular = fir({ firNumber: 'FIR/0001/2024' });
  const zero = fir({ firNumber: 'ZERO FIR/0001/2024', id: 'FIR-HAR-PNP-CBG-2024-ZERO-0001', policeStation: 'PS Chandni Bagh Panipat' });
  const result = dups.dedupeFirRecords([regular, zero]);
  assert.equal(result.records.length, 2);
  assert.equal(result.removed.length, 0);

  const duplicateZero = dups.dedupeFirRecords([
    zero,
    fir({ ...zero, id: 'legacy-zero-row' }),
  ]);
  assert.equal(duplicateZero.records.length, 1);
  assert.equal(duplicateZero.removed.length, 1);
});

test('dedupe keeps the canonical row, its order, and every keyless row', () => {
  const legacy = fir();
  const canonical = fir({ id: 'FIR-HAR-PNP-CYBER-2024-0197' });
  const other = fir({ id: 'u1', firNumber: 'FIR/0198/2024', firYear: 2024 });
  const keyless = { id: 'x', firNumber: '', firYear: 2024 };
  const result = dups.dedupeFirRecords([legacy, other, canonical, keyless]);
  assert.equal(result.records.map(record => record.id).join(','), 'u1,FIR-HAR-PNP-CYBER-2024-0197,x');
  assert.equal(result.removed.map(record => record.id).join(','), 'fir_pnp_cyb_2024_0197');
});

test('dedupe prefers the row that actually carries documents when ids are equal in kind', () => {
  const bare = fir({ id: 'a1', documents: [] });
  const rich = fir({ id: 'a2', documents: [{ id: 'd1' }, { id: 'd2' }] });
  const result = dups.dedupeFirRecords([bare, rich]);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].id, 'a2');
});

test('readFirRecords hides a duplicate number row from every register reader', async () => {
  const records = [fir(), fir({ id: 'FIR-HAR-PNP-CYBER-2024-0197' })];
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  const runtime = {
    caseStoreFreshVersion: async () => 1, caseStoreVersion: () => 1,
    readCaseRecords: async () => records, readCaseRecordsByIds: async () => [],
    usesPostgresStore: () => true, withCaseRecordTransaction: async update => update({}),
    writeCaseRecords: async () => {}, writeCaseRecordSubset: async () => {},
  };
  const repo = loader({
    '@/lib/runtimeJsonStore': runtime,
    '@/services/masterLocationReferences': { readMasterLocationReferences: async () => ({ caseRecord: row => row, location: row => row }) },
  })('src/services/firRepository.ts');
  let read;
  try {
    read = await repo.readFirRecords();
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(read.length, 1);
  assert.equal(read[0].id, 'FIR-HAR-PNP-CYBER-2024-0197');
  assert.match(warnings.join(' '), /hid 1 duplicate FIR number row/);
});
