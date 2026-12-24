const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript'), path = require('node:path');
const { test } = require('node:test'), assert = require('node:assert/strict');
function load(file, mocks = {}) {
  const cache = new Map();
  function run(f) {
    f = path.resolve(f);
    if (cache.has(f)) return cache.get(f);
    const exports = {}; cache.set(f, exports);
    const ctx = { exports, Date, Intl, Math, Response, Request, URL, Buffer, process, console, setTimeout, clearTimeout, require(n) {
      if (n in mocks) return mocks[n];
      if (n.startsWith('@/')) return run('src/' + n.slice(2) + '.ts');
      return require(n);
    } };
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, ctx, { filename: f });
    return exports;
  }
  return run(file);
}
const access = load('src/lib/recordOwnership.ts');

const saho = { id: 'usr_sho_1', pno: 'HR-1001', name: 'SHO One', role: 'SHO' };
const other = { id: 'usr_sho_2', pno: 'HR-2002', name: 'SHO Two', role: 'SHO' };
const dev = { id: 'cms_developer_admin', pno: 'DEV-ADMIN', name: 'Developer Admin', role: 'SUPER_ADMIN' };

test('only the officer who entered the record is its creator', () => {
  const fir = { createdById: 'usr_sho_1', createdByName: 'SHO One' };
  assert.equal(access.isRecordCreator(saho, fir), true);
  assert.equal(access.isRecordCreator(other, fir), false);
  assert.equal(access.canEditRecord(other, fir), false);
});

test('incorrect legacy records still match the recorded author fields', () => {
  assert.equal(access.isRecordCreator(saho, { registeredBy: 'SHO One' }), true);
  assert.equal(access.isRecordCreator(other, { registeredBy: 'SHO One' }), false);
  assert.equal(access.isRecordCreator(saho, { ownerId: 'usr_sho_1' }), true);
  assert.equal(access.isRecordCreator(saho, { uploadedById: 'usr_sho_1' }), true);
  assert.equal(access.isRecordCreator(saho, { actualAuthor: { pno: 'HR-1001', name: 'SHO One' } }), true);
});

test('developer admin can edit any record (override stays)', () => {
  const fir = { createdById: 'usr_sho_1', createdByName: 'SHO One' };
  assert.equal(access.canEditRecord(dev, fir), true);
  assert.equal(access.canEditRecord(null, fir), false);
});

test('GD creator is read from the first CREATED audit event', () => {
  const record = {
    actualAuthor: { pno: 'HR-2002', name: 'SHO Two' },
    auditTrail: [
      { action: 'CREATED', performedByPno: 'HR-1001', performedBy: 'SHO One' },
      { action: 'LOCKED', performedByPno: 'HR-3003', performedBy: 'Verifier' },
      { action: 'EDITED', performedByPno: 'HR-2002', performedBy: 'SHO Two' },
    ],
  };
  assert.equal(access.isGdCreator(saho, record), true);
  assert.equal(access.isGdCreator(other, record), false);
  assert.equal(access.canEditGdRecord(saho, record), true);
  assert.equal(access.canEditGdRecord(other, record), false);
  assert.equal(access.canEditGdRecord(dev, record), true);
});

test('GD creator falls back to actualAuthor for rows without an audit trail', () => {
  const record = { actualAuthor: { pno: 'HR-1001', name: 'SHO One' }, auditTrail: [] };
  assert.equal(access.isGdCreator(saho, record), true);
  assert.equal(access.isGdCreator(other, record), false);
});

test('IIF forms have no order lock; creator, assigned IO and Developer Admin can fill them', () => {
  const lockModule = load('src/lib/firWorkflowLock.ts');
  assert.equal(lockModule.isPreviousFormLocked, undefined, 'forward-only IIF order lock is removed');

  const fir = {
    id: 'f1',
    createdById: 'usr_sho_1',
    createdByName: 'SHO One',
    assignedIoId: 'usr_io_1',
    assignedIoName: 'IO One',
    documents: [{ id: 'd1', documentType: 'IIF_III' }],
    reports: [{ id: 'r1' }],
  };
  const assigned = { id: 'usr_io_1', pno: 'HR-4004', name: 'IO One', role: 'ENQUIRY_OFFICER' };
  assert.equal(access.canFillIifForms(saho, fir), true, 'FIR creator');
  assert.equal(access.canFillIifForms(dev, fir), true, 'Developer Admin');
  assert.equal(access.canFillIifForms(assigned, fir), true, 'assigned IO');
  assert.equal(access.canFillIifForms(other, fir), false, 'another officer');
});

test('the same-accused arrest-form duplicate guard stays', () => {
  const { isAccusedArrestFilled } = load('src/lib/firWorkflowLock.ts');
  const accused = { id: 'acc1', name: 'Accused One', isArrested: true };
  assert.equal(isAccusedArrestFilled({ accusedList: [accused], documents: [] }, accused, 0), true);
  assert.equal(
    isAccusedArrestFilled(
      { accusedList: [{ id: 'acc2', name: 'Accused Two' }], documents: [{ id: 'd1', documentType: 'IIF_III', arrestAccusedId: 'acc2' }] },
      { id: 'acc2', name: 'Accused Two' },
      0,
    ),
    true,
  );
  assert.equal(isAccusedArrestFilled({ accusedList: [{ id: 'acc3', name: 'Accused Three' }], documents: [] }, { id: 'acc3', name: 'Accused Three' }, 0), false);
});
