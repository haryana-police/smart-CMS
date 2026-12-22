const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript'), path = require('node:path');
const { test } = require('node:test'), assert = require('node:assert/strict');

function load(file) {
  const mocks = {};
  const cache = new Map();
  function run(f) {
    f = path.resolve(f);
    if (cache.has(f)) return cache.get(f);
    const exports = {}; cache.set(f, exports);
    const ctx = { exports, Date, Intl, Math, console, require(n) {
      if (n in mocks) return mocks[n];
      if (n.startsWith('@/')) return run('src/' + n.slice(2) + '.ts');
      return require(n);
    } };
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, ctx, { filename: f });
    return exports;
  }
  return run(file);
}

test('legacy string actsAndSectionsList rows are normalised instead of crashing', () => {
  const { normalizeFirActList } = load('src/lib/firActs.ts');
  const rows = normalizeFirActList([
    '305 BNS 2023',
    '127(6) BNS 2023',
    '148, 149, 323, 506 IPC 1860',
    'Bharatiya Nyaya Sanhita, 2023 (BNS): 318(4)',
    'IPC 1860',
  ]);
  assert.equal(rows.length, 5);
  assert.equal(rows[0].act, 'BNS 2023');
  assert.equal(rows[0].sections, '305');
  assert.equal(rows[1].sections, '127(6)');
  assert.equal(rows[2].act, 'IPC 1860');
  assert.equal(rows[2].sections, '148, 149, 323, 506');
  assert.equal(rows[3].act, 'Bharatiya Nyaya Sanhita, 2023 (BNS)');
  assert.equal(rows[3].sections, '318(4)');
  assert.equal(rows[4].act, 'IPC 1860');
  assert.equal(rows[4].sections, '');
});

test('current object rows, section arrays and malformed rows survive normalisation', () => {
  const { normalizeFirActList } = load('src/lib/firActs.ts');
  const rows = normalizeFirActList([
    { id: 'a1', act: 'BNS 2023', sections: '318(4)' },
    { act: 'IPC 1860', sections: ['148', '149'] },
    { act: 'Only Act' },
    { act: '', sections: '' },
    null,
    42,
  ]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].id, 'a1');
  assert.equal(rows[1].sections, '148, 149');
  assert.equal(rows[2].act, 'Only Act');
  assert.equal(rows[2].sections, '');
  assert.equal(JSON.stringify(normalizeFirActList(undefined)), '[]');
  assert.equal(JSON.stringify(normalizeFirActList('not-an-array')), '[]');
});

test('diff tokens are generated for both legacy and current rows', () => {
  const { firActListTokens, normalizeFirActList } = load('src/lib/firActs.ts');
  const tokens = firActListTokens(normalizeFirActList(['305 BNS 2023', { act: 'IPC 1860', sections: '148, 149' }, { act: 'Only Act' }]));
  assert.equal(
    JSON.stringify(tokens),
    JSON.stringify(['BNS 2023 Sec 305', 'IPC 1860 Sec 148', 'IPC 1860 Sec 149', 'Only Act']),
  );
});
