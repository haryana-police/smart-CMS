// Unit tests for the officer-assignment matcher used by the auto-release sweep
// (transfer / deactivation / deletion of an EO or IO).
// Run: node --experimental-strip-types --test tests/officer-assignment.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { officerAssignmentMatches } from '../src/lib/officerAssignment.ts';

const officer = { id: 'usr_eo_42', pno: 'HR-04291882', fullName: 'SI Vikram Singh' };

test('matches by exact account id', () => {
  assert.equal(officerAssignmentMatches(officer, { id: 'usr_eo_42' }), true);
});

test('does not match a different account id', () => {
  assert.equal(officerAssignmentMatches(officer, { id: 'usr_eo_43' }), false);
});

test('matches by PNO ignoring HR- prefix, case and separators', () => {
  assert.equal(officerAssignmentMatches(officer, { pno: 'HR04291882' }), true);
  assert.equal(officerAssignmentMatches(officer, { pno: '04291882' }), true);
});

test('does not match a different PNO', () => {
  assert.equal(officerAssignmentMatches(officer, { pno: 'HR-05192834' }), false);
});

test('matches by name only when the record has no id or PNO', () => {
  assert.equal(officerAssignmentMatches(officer, { name: 'SI Vikram Singh' }), true);
  assert.equal(officerAssignmentMatches(officer, { name: 'Vikram  Singh' }), true);
});

test('never falls back to a name match when a stronger identifier exists', () => {
  // Different id, same-looking name: must NOT match.
  assert.equal(officerAssignmentMatches(officer, { id: 'usr_eo_99', name: 'SI Vikram Singh' }), false);
  assert.equal(officerAssignmentMatches(officer, { pno: 'HR-99999999', name: 'SI Vikram Singh' }), false);
});

test('rank/title decorations do not break the name match', () => {
  assert.equal(officerAssignmentMatches(officer, { name: 'Sub-Inspector Vikram Singh' }), true);
});

test('empty assignments never match', () => {
  assert.equal(officerAssignmentMatches(officer, {}), false);
  assert.equal(officerAssignmentMatches({}, { id: 'usr_eo_42' }), false);
});
