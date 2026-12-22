const { test } = require('node:test');
const assert = require('node:assert/strict');

let mod;
const load = async () => (mod ??= await import('../scripts/fir-owner-defaults.mjs'));

const ajay = { id: 'hrms-staff-per_EFAYF2', fullName: 'AJAY KUMAR', pno: 'EFAYF2', station: 'PS Cyber Crime Panipat' };
const rekha = { id: 'hrms-staff-per_5I4LHG', fullName: 'REKHA', pno: '5I4LHG', station: 'PS Chandni Bagh Panipat' };
const testCyber = { id: 'test-cyber', fullName: 'Test Cyber Cell', pno: 'TEST-CYBER-01', station: 'PS Cyber Crime (Test)' };

test('station owner lookup prefers the exact station name, then the legacy station fingerprint', async () => {
  const { resolveStationSho, stationFingerprint } = await load();
  const index = {
    map: new Map([
      ['CYB', ajay],
      ['CBG', rekha],
      ['TEST cyber crime', testCyber],
    ]),
    exactMap: new Map([
      ['ps cyber crime panipat', ajay],
      ['ps cyber crime test', testCyber],
    ]),
  };
  assert.equal(resolveStationSho(index, 'PS Cyber Crime Panipat'), ajay);
  assert.equal(resolveStationSho(index, 'ps_pnp_cyber_crime'), ajay, 'legacy code falls back to CYB');
  assert.equal(resolveStationSho(index, 'PS Cyber Crime (Test)'), testCyber, 'test station is not confused with the real Cyber station');
  assert.equal(resolveStationSho(index, 'ps_pnp_chandni_bagh'), rekha, 'legacy CBG code maps to CBG SHO');
  assert.equal(stationFingerprint('PS Cyber Crime (Test)'), 'TEST crime cyber test');
});

test('a new seed row gets the station SHO as owner and a deterministic audit entry', async () => {
  const { withSeedShoOwner } = await load();
  const first = withSeedShoOwner({ id: 'seed-1', firNumber: 'FIR/0001/2026' }, ajay, {
    recordId: 'seed-1',
    force: true,
    now: '2026-12-22T00:00:00.000Z',
  });
  assert.equal(first.assigned, true);
  assert.equal(first.payload.createdById, ajay.id);
  assert.equal(first.payload.createdByName, ajay.fullName);
  assert.equal(first.payload.auditTrail.length, 1);
  assert.equal(first.payload.auditTrail[0].id, 'aud-seed-owner-seed-1');
  assert.equal(first.payload.auditTrail[0].action, 'OWNER_ASSIGNED');

  const second = withSeedShoOwner(first.payload, ajay, { recordId: 'seed-1', force: true });
  assert.equal(second.assigned, false, 're-running the seed must not duplicate the audit entry');
  assert.equal(second.payload.auditTrail.length, 1);
});

test('a live app owner is kept on seed merge; a stale legacy owner is replaced by the SHO', async () => {
  const { withSeedShoOwner } = await load();
  const validUserIds = new Set([ajay.id, 'app-owner']);
  const liveOwner = withSeedShoOwner(
    { id: 'f1', createdById: 'app-owner', createdByName: 'App Owner' },
    ajay,
    { recordId: 'f1', validUserIds },
  );
  assert.equal(liveOwner.assigned, false);
  assert.equal(liveOwner.payload.createdById, 'app-owner');

  const stale = withSeedShoOwner(
    { id: 'f2', createdById: 'usr_hrms_per_OLD', createdByName: 'Old name' },
    ajay,
    { recordId: 'f2', validUserIds },
  );
  assert.equal(stale.assigned, true);
  assert.equal(stale.payload.createdById, ajay.id);
  assert.equal(stale.reason, 'stale-owner');
});

test('without a station SHO the row is left untouched', async () => {
  const { withSeedShoOwner } = await load();
  const result = withSeedShoOwner({ id: 'f3' }, null, { recordId: 'f3', force: true });
  assert.equal(result.assigned, false);
  assert.equal(result.reason, 'no-sho');
  assert.equal(result.payload.createdById, undefined);
});
