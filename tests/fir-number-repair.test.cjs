const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const library = import(pathToFileURL(path.join(__dirname, '..', 'scripts', 'fir-number-repair-lib.mjs')).href);

// The station's 2026 register: uploaded cases 0560/0561 (6 Dec) and two cases
// the pre-fix form numbered 0001/0002 although they were registered on 9 and
// 10 Dec. The repair must move exactly those two, in date order.
const panchayatRegister = [
  { id: 'fir-0560', firNumber: 'FIR/0560/2026', firYear: '2026', firDate: '2026-12-06', firTime: '13:45', policeStation: 'PS Chandni Bagh Panipat' },
  { id: 'fir-0561', firNumber: 'FIR/0561/2026', firYear: '2026', firDate: '2026-12-06', firTime: '18:39', policeStation: 'PS Chandni Bagh Panipat' },
  { id: 'fir-0001', firNumber: 'FIR/0001/2026', firYear: '2026', firDate: '2026-12-09', firTime: '20:58', policeStation: 'PS Chandni Bagh Panipat', complainantName: 'MAMTA' },
  { id: 'fir-0002', firNumber: 'FIR/0002/2026', firYear: '2026', firDate: '2026-12-10', firTime: '21:19', policeStation: 'PS Chandni Bagh Panipat', complainantName: 'SACHIN' },
];

test('out-of-series FIRs take the next register numbers in date and time order', async () => {
  const { planRenumbering } = await library;
  const { changes } = planRenumbering(panchayatRegister);
  assert.deepEqual(
    changes.map((change) => [change.oldNumber, change.newNumber]),
    [['FIR/0001/2026', 'FIR/0562/2026'], ['FIR/0002/2026', 'FIR/0563/2026']],
  );
  assert.equal(changes[0].complainantName, 'MAMTA');
  assert.equal(changes[1].complainantName, 'SACHIN');
});

test('a register that already follows its numbers is left untouched', async () => {
  const { planRenumbering } = await library;
  const ordered = [
    { id: 'a', firNumber: 'FIR/0560/2026', firDate: '2026-12-06', firTime: '13:45', policeStation: 'PS A' },
    { id: 'b', firNumber: 'FIR/0561/2026', firDate: '2026-12-06', firTime: '18:39', policeStation: 'PS A' },
    { id: 'c', firNumber: 'FIR/0562/2026', firDate: '2026-12-09', firTime: '20:58', policeStation: 'PS A' },
  ];
  assert.deepEqual(planRenumbering(ordered).changes, []);
});

test('a low number dated before the register frontier is left alone', async () => {
  const { planRenumbering } = await library;
  const register = [
    ...panchayatRegister,
    // Back-dated entry that predates 0561; its low number is historical, not a bug.
    { id: 'fir-0003', firNumber: 'FIR/0003/2026', firDate: '2026-11-02', firTime: '10:00', policeStation: 'PS Chandni Bagh Panipat' },
  ];
  const { changes } = planRenumbering(register);
  assert.deepEqual(changes.map((change) => change.oldNumber), ['FIR/0001/2026', 'FIR/0002/2026']);
});

test('a duplicated number is reported, never silently moved', async () => {
  const { planRenumbering } = await library;
  const register = [
    { id: 'first', firNumber: 'FIR/0561/2026', firDate: '2026-12-01', firTime: '09:00', policeStation: 'PS A' },
    { id: 'duplicate', firNumber: 'FIR/0561/2026', firDate: '2026-12-05', firTime: '11:00', policeStation: 'PS A' },
    { id: 'old-gap', firNumber: 'FIR/0007/2026', firDate: '2026-11-01', firTime: '08:00', policeStation: 'PS A' },
  ];
  const plan = planRenumbering(register);
  assert.deepEqual(plan.changes, []);
  assert.equal(plan.warnings.length, 1);
  assert.match(plan.warnings[0], /reuses a number/);
});

test('a late record colliding with an early-year number is still moved out of the series', async () => {
  const { planRenumbering } = await library;
  const register = [
    // Placeholder rows the import placed at the start of the year.
    { id: 'seed-0001', firNumber: 'FIR/0001/2026', firDate: '2026-01-01', firTime: '00:00', policeStation: 'PS A' },
    { id: 'seed-0002', firNumber: 'FIR/0002/2026', firDate: '2026-01-01', firTime: '00:00', policeStation: 'PS A' },
    { id: 'fir-0561', firNumber: 'FIR/0561/2026', firDate: '2026-12-06', firTime: '18:39', policeStation: 'PS A' },
    // The complaint-derived cases that reused 0001/0002 months later.
    { id: 'late-0001', firNumber: 'FIR/0001/2026', firDate: '2026-12-09', firTime: '20:58', policeStation: 'PS A' },
    { id: 'late-0002', firNumber: 'FIR/0002/2026', firDate: '2026-12-10', firTime: '21:19', policeStation: 'PS A' },
  ];
  const plan = planRenumbering(register);
  assert.deepEqual(
    plan.changes.map((change) => [change.id, change.newNumber]),
    [['late-0001', 'FIR/0562/2026'], ['late-0002', 'FIR/0563/2026']],
  );
  // The early duplicate is reported, never silently rewritten.
  assert.ok(plan.warnings.some((warning) => warning.includes('reuses a number')));
});

test('a stray high number from an import does not drag the series forward', async () => {
  const { planRenumbering } = await library;
  // Cyber Crime Panipat 2024 stands at 0268 on 24 Dec; a stray FIR/0694/2024
  // imported with a 20 Dec date must not turn the four real entries into
  // "out of series" records.
  const register = [];
  for (let index = 0; index < 10; index += 1) {
    register.push({
      id: `real-${index}`,
      firNumber: `FIR/0${259 + index}/2024`,
      firDate: `2024-12-${String(15 + index).padStart(2, '0')}`,
      firTime: '21:00',
      policeStation: 'PS Cyber',
    });
  }
  register.push({ id: 'stray', firNumber: 'FIR/0694/2024', firDate: '2024-12-20', firTime: '', policeStation: 'PS Cyber' });
  const plan = planRenumbering(register);
  assert.deepEqual(plan.changes, []);
  assert.equal(plan.warnings.length, 1);
  assert.match(plan.warnings[0], /stray entry/);
});

test('other stations and other years keep their own series', async () => {
  const { planRenumbering } = await library;
  const register = [
    ...panchayatRegister,
    { id: 'other-station', firNumber: 'FIR/0001/2026', firDate: '2026-12-09', firTime: '12:00', policeStation: 'PS Model Town Panipat' },
    { id: 'other-station-max', firNumber: 'FIR/0002/2026', firDate: '2026-12-10', firTime: '12:00', policeStation: 'PS Model Town Panipat' },
    { id: 'last-year', firNumber: 'FIR/0001/2025', firDate: '2025-12-31', firTime: '23:00', policeStation: 'PS Chandni Bagh Panipat' },
    { id: 'last-year-max', firNumber: 'FIR/0120/2025', firDate: '2025-06-01', firTime: '10:00', policeStation: 'PS Chandni Bagh Panipat' },
  ];
  const { changes } = planRenumbering(register);
  assert.deepEqual(
    changes.map((change) => [change.id, change.newNumber]),
    [
      ['last-year', 'FIR/0121/2025'],
      ['fir-0001', 'FIR/0562/2026'],
      ['fir-0002', 'FIR/0563/2026'],
    ],
  );
  // --station only touches the selected register.
  const filtered = planRenumbering(register, { station: 'Model Town' });
  assert.deepEqual(filtered.changes, []);
});

test('legacy DD/MM/YYYY dates order the repair correctly and unreadable numbers are reported', async () => {
  const { planRenumbering, firDateTimeMs, parseFirSequence, yearFromDateText } = await library;
  assert.equal(yearFromDateText('31/12/2025'), 2025);
  assert.equal(yearFromDateText('2026-12-10'), 2026);
  assert.equal(parseFirSequence('FIR/0561/2026', 2026), 561);
  assert.ok(Number.isNaN(parseFirSequence('FIR//2026', 2026)));
  assert.ok(firDateTimeMs({ firDate: '09/12/2026', firTime: '20:58' }) > firDateTimeMs({ firDate: '06/12/2026', firTime: '18:39' }));

  const register = [
    { id: 'max', firNumber: 'FIR/0561/2026', firDate: '06/12/2026', firTime: '18:39', policeStation: 'PS A' },
    { id: 'late', firNumber: 'FIR/0001/2026', firDate: '09/12/2026', firTime: '20:58', policeStation: 'PS A' },
    { id: 'broken', firNumber: 'FIR//2026', firDate: '10/12/2026', firTime: '10:00', policeStation: 'PS A' },
  ];
  const plan = planRenumbering(register);
  assert.deepEqual(plan.changes.map((change) => [change.id, change.newNumber]), [['late', 'FIR/0562/2026']]);
  assert.equal(plan.warnings.length, 1);
  assert.match(plan.warnings[0], /no readable sequence/);
});
