const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript'), path = require('node:path');
const { test } = require('node:test'), assert = require('node:assert/strict');
const load = (() => {
  const cache = new Map();
  function load(file) {
    file = path.resolve(file);
    if (cache.has(file)) return cache.get(file);
    const exports = {}; cache.set(file, exports);
    const ctx = { exports, process, console, require: n => require(n) };
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, ctx, { filename: file });
    return exports;
  }
  return load;
})();

test('CrimeGPT opens for the SP, ASP and Developer Administrator only', () => {
  const { canUseCrimeGpt } = load('src/lib/crimeGptAccess.ts');
  assert.equal(canUseCrimeGpt({ id: 'cms_developer_admin', role: 'SUPER_ADMIN' }), true);
  assert.equal(canUseCrimeGpt({ id: 'sp1', role: 'SP_DISTRICT' }), true);
  assert.equal(canUseCrimeGpt({ id: 'sp2', role: 'SP' }), true);
  assert.equal(canUseCrimeGpt({ id: 'asp1', role: 'ASP' }), true);
  assert.equal(canUseCrimeGpt({ id: 'asphq', role: 'ASP_HQ' }), true);
  // An ASP is stored as DSP_SUBDIV scope in the session and only shows ASP in roleDisplay.
  assert.equal(canUseCrimeGpt({ id: 'asp2', role: 'DSP_SUBDIV', roleDisplay: 'ASP' }), true);
  assert.equal(canUseCrimeGpt({ id: 'sho1', role: 'SHO' }), false);
  assert.equal(canUseCrimeGpt({ id: 'dsp1', role: 'DSP_SUBDIV' }), false);
  assert.equal(canUseCrimeGpt(null), false);
});
