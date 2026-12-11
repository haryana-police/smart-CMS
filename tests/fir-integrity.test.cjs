const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');

function loadModule(file, context = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, require: (name) => name === '@/lib/officerRoles'
    ? loadModule('src/lib/officerRoles.ts')
    : ({ MOCK_ENQUIRY_OFFICERS: [
    { id: 'eo_1', name: 'SI Vikram Singh', pno: 'HR-07182930', rank: 'SI' },
    { id: 'eo_2', name: 'ASI Ramesh Chander', pno: 'HR-06281923', rank: 'ASI' },
  ] }), ...context });
  return exports;
}

const {
  isUserAssignedIo, isFirVisibleToUser, nextFirNumber, firPendingDays, canRegisterFir, canManageLegacyChallan,
  firYearOf, firYearFromDate, firSequenceNumber, stationMatches, resolveNewFirNumber,
} = loadModule('src/lib/firIntegrity.ts');

test('MM has the same station-scoped FIR permissions as MHC', () => {
  const station = { id: 'chandnibagh', name: 'PS Chandnibagh', district: 'Panipat' };
  const ownFir = { policeStation: station.name, district: station.district, custodyUnit: station };
  const otherFir = { ...ownFir, custodyUnit: { ...station, id: 'other', name: 'PS City Panipat' } };
  for (const role of ['MHC_GD_INCHARGE', 'MM']) {
    const user = { id: role, role, unitId: station.id, district: station.district, stationName: station.name };
    assert.equal(canRegisterFir(role), true);
    assert.equal(isFirVisibleToUser(user, ownFir), true);
    assert.equal(isFirVisibleToUser(user, otherFir), false);
    assert.equal(canManageLegacyChallan(user, ownFir, 'submit'), true);
    assert.equal(canManageLegacyChallan(user, ownFir, 'prepare'), false);
  }
});

test('SHO sees only FIRs from their assigned police station', () => {
  const shoPanipat = { id: 'usr_sho_1', name: 'Inspector Rajesh Kumar', role: 'SHO', stationName: 'PS City Panipat' };
  const cityFir = { firNumber: 'FIR/0001/2026', policeStation: 'PS City Panipat', district: 'Panipat' };
  const chandniBaghFir = { firNumber: 'FIR/0001/2026', policeStation: 'PS Chandni Bagh Panipat', district: 'Panipat' };
  const modelTownFir = { firNumber: 'FIR/0001/2026', policeStation: 'PS Model Town Panipat' };

  assert.equal(isFirVisibleToUser(shoPanipat, cityFir), true);
  assert.equal(isFirVisibleToUser(shoPanipat, chandniBaghFir), false);
  assert.equal(isFirVisibleToUser(shoPanipat, modelTownFir), false);
});

test('Superior district officer (SP) sees FIRs from all police stations', () => {
  const spPanipat = { id: 'usr_sp_1', name: 'Sh. Mayank Mishra, IPS', role: 'SP_DISTRICT', district: 'Panipat', stationName: 'District Police Office Panipat' };
  const cityFir = { firNumber: 'FIR/0001/2026', policeStation: 'PS City Panipat', district: 'Panipat' };
  const chandniBaghFir = { firNumber: 'FIR/0001/2026', policeStation: 'PS Chandni Bagh Panipat', district: 'Panipat' };

  assert.equal(isFirVisibleToUser(spPanipat, cityFir), true);
  assert.equal(isFirVisibleToUser(spPanipat, chandniBaghFir), true);
});

test('SI Vikram matches FIR assigned via MOCK_ENQUIRY_OFFICERS id (eo_1)', () => {
  const vikramUser = { id: 'usr_eo_1', name: 'Sub-Inspector Vikram Singh', pno: 'HR-07182930', role: 'ENQUIRY_OFFICER' };
  const fir = { assignedIoId: 'eo_1', assignedIoName: 'SI Vikram Singh' };
  assert.equal(isUserAssignedIo(vikramUser, fir), true);
});

test('conflicting officer ID cannot be overridden by matching name)', () => {
  const vikramUser = { id: 'usr_eo_1', name: 'Sub-Inspector Vikram Singh', pno: 'HR-07182930', role: 'ENQUIRY_OFFICER' };
  const fir = { assignedIoId: 'eo-004', assignedIoName: 'ASI Vikram Singh' };
  assert.equal(isUserAssignedIo(vikramUser, fir), false);
});

test('SI Vikram does NOT match FIR assigned to another officer (ASI Ramesh Chander)', () => {
  const vikramUser = { id: 'usr_eo_1', name: 'Sub-Inspector Vikram Singh', pno: 'HR-07182930', role: 'ENQUIRY_OFFICER' };
  const fir = { assignedIoId: 'eo_2', assignedIoName: 'ASI Ramesh Chander' };
  assert.equal(isUserAssignedIo(vikramUser, fir), false);
});

test('Null or empty IO details safely return false', () => {
  const vikramUser = { id: 'usr_eo_1', name: 'Sub-Inspector Vikram Singh', pno: 'HR-07182930' };
  assert.equal(isUserAssignedIo(vikramUser, {}), false);
  assert.equal(isUserAssignedIo(null, { assignedIoName: 'SI Vikram Singh' }), false);
});

test('nextFirNumber correctly scopes per police station and resets on new year', () => {
  const firs = [
    { firNumber: 'FIR/0001/2026', firYear: 2026, policeStation: 'PS City Panipat' },
    { firNumber: 'FIR/0002/2026', firYear: 2026, policeStation: 'PS City Panipat' },
    { firNumber: 'FIR/0003/2026', firYear: 2026, policeStation: 'PS City Panipat' },
    // Another station has registered up to 0005
    { firNumber: 'FIR/0005/2026', firYear: 2026, policeStation: 'PS Model Town Panipat' },
    // An old year 2025 has higher numbers
    { firNumber: 'FIR/0120/2025', firYear: 2025, policeStation: 'PS City Panipat' },
  ];

  // For PS City Panipat in 2026: last was 0003, next MUST be 0004/2026
  assert.equal(nextFirNumber(firs, 2026, 'PS City Panipat'), 'FIR/0004/2026');

  // For PS Model Town Panipat in 2026: last was 0005, next MUST be 0006/2026
  assert.equal(nextFirNumber(firs, 2026, 'PS Model Town Panipat'), 'FIR/0006/2026');

  // For a fresh station (e.g. PS Samalkha) with 0 records in 2026: next MUST start at 0001/2026
  assert.equal(nextFirNumber(firs, 2026, 'PS Samalkha'), 'FIR/0001/2026');

  // New year (1st Jan 12:00 AM onwards -> 2027): MUST reset to 0001/2027
  assert.equal(nextFirNumber(firs, 2027, 'PS City Panipat'), 'FIR/0001/2027');
});

test('imported string firm years still advance the register instead of restarting at 0001', () => {
  // prisma/chandinibagh-2024-seed.json stores firYear as "2026"; a strict ===
  // against the numeric year dropped all 556 station records and returned 0001.
  const imported = [
    { firNumber: 'FIR/0559/2026', firYear: '2026', policeStation: 'PS Chandni Bagh Panipat' },
    { firNumber: 'FIR/0560/2026', firYear: '2026', policeStation: 'PS Chandni Bagh Panipat' },
    { firNumber: 'FIR/0561/2026', firYear: '2026', policeStation: 'PS Chandni Bagh Panipat' },
    { firNumber: 'FIR/0838/2025', firYear: '2025', policeStation: 'PS Chandni Bagh Panipat' },
  ];
  assert.equal(nextFirNumber(imported, 2026, 'PS Chandni Bagh Panipat'), 'FIR/0562/2026');
  assert.equal(nextFirNumber(imported, 2025, 'PS Chandni Bagh Panipat'), 'FIR/0839/2025');
});

test('a record without a usable year falls back to the year inside its FIR number', () => {
  assert.equal(nextFirNumber([{ firNumber: 'FIR/0012/2026' }], 2026), 'FIR/0013/2026');
});

test('the next number follows the uploaded register even when HRMS spells the station differently', () => {
  // The form speaks "PS Chandni Bagh Panipat"; HRMS and the importers say
  // "CHANDNIBAGH". They must resolve to one register or the series restarts.
  const uploaded = [
    { firNumber: 'FIR/0560/2026', firYear: '2026', firDate: '2026-12-06', policeStation: 'CHANDNIBAGH', district: 'Panipat' },
    { firNumber: 'FIR/0561/2026', firYear: '2026', firDate: '2026-12-06', policeStation: 'PS Chandni Bagh', district: 'PANIPAT' },
    { firNumber: 'FIR/0838/2025', firYear: '2025', firDate: '31/12/2025', policeStation: 'PS CHANDNI BAGH', district: 'Panipat' },
  ];
  assert.equal(nextFirNumber(uploaded, 2026, 'PS Chandni Bagh Panipat', 'Panipat'), 'FIR/0562/2026');
  assert.equal(nextFirNumber(uploaded, 2025, 'PS Chandni Bagh Panipat', 'Panipat'), 'FIR/0839/2025');
  // A different station in the same district never advances this series.
  assert.equal(nextFirNumber(uploaded, 2026, 'PS Model Town Panipat', 'Panipat'), 'FIR/0001/2026');
});

test('every number spelling the register contains advances the series; a corrupt row does not rewind it', () => {
  const mixed = [
    { firNumber: 'FIR No. 0100/2026', firYear: '2026', policeStation: 'PS A' },
    { firNumber: 'FIR-0150-2026', firYear: '2026', policeStation: 'PS A' },
    { firNumber: 'ZERO FIR/0175/2026', firYear: '2026', policeStation: 'PS A' },
    { firNumber: 'FIR//2026', firYear: '2026', policeStation: 'PS A' },
  ];
  assert.equal(firSequenceNumber('FIR No. 0100/2026'), 100);
  assert.equal(firSequenceNumber('FIR-0150-2026', 2026), 150);
  assert.equal(firSequenceNumber('ZERO FIR/0175/2026', 2026), 175);
  assert.ok(Number.isNaN(firSequenceNumber('FIR//2026')));
  assert.equal(nextFirNumber(mixed, 2026, 'PS A'), 'FIR/0176/2026');
});

test('legacy DD/MM/YYYY rows are read with their own year, never the host clock', () => {
  assert.equal(firYearFromDate('2026-12-10'), 2026);
  assert.equal(firYearFromDate('31/12/2025'), 2025);
  // 1 January in IST is still 1 January on a UTC/UTC-behind test VM.
  assert.equal(firYearFromDate('2027-01-01'), 2027);
  assert.equal(firYearFromDate('01/01/2027'), 2027);
  assert.equal(firYearOf({ firNumber: 'FIR/0007/2025', firYear: '2025' }), 2025);
  assert.equal(firYearOf({ firNumber: 'FIR/0007', firDate: '09/12/2024' }), 2024);
  const legacy = [{ firNumber: 'FIR/0450/2025', firDate: '31/12/2025', policeStation: 'PS A' }];
  assert.equal(nextFirNumber(legacy, 2025, 'PS A'), 'FIR/0451/2025');
});

test('a new FIR keeps a real registration number but never restarts an uploaded series', () => {
  const register = [
    { firNumber: 'FIR/0560/2026', firYear: '2026', firDate: '2026-12-06', policeStation: 'CHANDNIBAGH', district: 'Panipat' },
    { firNumber: 'FIR/0561/2026', firYear: '2026', firDate: '2026-12-06', policeStation: 'CHANDNIBAGH', district: 'Panipat' },
  ];
  const station = 'PS Chandni Bagh Panipat';
  // A client that has not seen the upload proposes 0001 — the server corrects it.
  assert.equal(resolveNewFirNumber(register, 'FIR/0001/2026', 2026, station, 'Panipat'), 'FIR/0562/2026');
  // An up-to-date client is left alone.
  assert.equal(resolveNewFirNumber(register, 'FIR/0562/2026', 2026, station, 'Panipat'), 'FIR/0562/2026');
  // An officer taking the number from the physical register ahead of the series keeps it.
  assert.equal(resolveNewFirNumber(register, 'FIR/0700/2026', 2026, station, 'Panipat'), 'FIR/0700/2026');
  // A reused number inside the series is never accepted.
  assert.equal(resolveNewFirNumber(register, 'FIR/0560/2026', 2026, station, 'Panipat'), 'FIR/0562/2026');
  // A corrupt number is replaced, not inserted.
  assert.equal(resolveNewFirNumber(register, 'FIR//2026', 2026, station, 'Panipat'), 'FIR/0562/2026');
  // Another station of the same district still starts its own series.
  assert.equal(resolveNewFirNumber(register, 'FIR/0001/2026', 2026, 'PS Samalkha', 'Panipat'), 'FIR/0001/2026');
});

test('station matching is symmetric about the district suffix and compound spellings', () => {
  assert.equal(stationMatches('PS City Panipat', undefined, 'PS City Panipat', 'Panipat'), true);
  assert.equal(stationMatches('CHANDNIBAGH', 'Panipat', 'PS Chandni Bagh Panipat', 'Panipat'), true);
  assert.equal(stationMatches('PS Chandni Bagh Panipat', 'Panipat', 'CHANDNIBAGH', 'Panipat'), true);
  assert.equal(stationMatches('PS City Panipat', 'Panipat', 'PS Chandni Bagh Panipat', 'Panipat'), false);
  assert.equal(stationMatches(undefined, 'Panipat', 'PS City Panipat', 'Panipat'), false);
});

test('visibility fails closed for missing stations and other districts', () => {
  assert.equal(isFirVisibleToUser({role:'SHO'}, {policeStation:'PS A'}), false);
  assert.equal(isFirVisibleToUser({role:'SHO',stationName:'PS A'}, {}), false);
  assert.equal(isFirVisibleToUser({role:'SP_DISTRICT',district:'Panipat'}, {district:'Karnal'}), false);
  assert.equal(isFirVisibleToUser({role:'SP_DISTRICT'}, {district:'Panipat'}), false);
  assert.equal(isFirVisibleToUser({role:'SUPER_ADMIN'}, {}), true);
});
test('assignment is the IO permission: assigned cases stay visible, the station list stays hidden', () => {
  assert.equal(isUserAssignedIo({name:'Ram'}, {assignedIoName:'SI Ram Kumar'}), false);
  assert.equal(isUserAssignedIo({name:'Ram Kumar'}, {assignedIoName:'SI Ram Kumar'}), true);
  // An assigned IO sees exactly their case, even across a station boundary.
  assert.equal(isFirVisibleToUser({id:'io1',stationName:'PS A'}, {assignedIoId:'io1',policeStation:'PS B'}), true);
  // A same-station IO without assignment never sees the station list or other officers' cases.
  assert.equal(isFirVisibleToUser({id:'io2',stationName:'PS A'}, {assignedIoId:'io1',policeStation:'PS A'}), false);
  assert.equal(isFirVisibleToUser({id:'io2',stationName:'PS A'}, {policeStation:'PS A'}), false);
});
