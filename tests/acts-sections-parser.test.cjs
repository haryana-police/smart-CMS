const test = require('node:test');
const assert = require('node:assert/strict');

const { parseActsAndSections } = require('../src/lib/actsSectionsParser.ts');

test('returns empty list when both string and structured list are empty', () => {
  assert.deepEqual(parseActsAndSections('', []), []);
  assert.deepEqual(parseActsAndSections(undefined, undefined), []);
});

test('prefers structured actsAndSectionsList when provided', () => {
  const result = parseActsAndSections('IGNORED - 1', [
    { id: '1', act: 'IPC, 1860', sections: '379B, 34, 201' },
    { id: '2', act: 'ARMS ACT, 1959', sections: '25 (1-B)(a), 8' },
  ]);
  assert.deepEqual(result, [
    { act: 'IPC, 1860', sections: '379B, 34, 201' },
    { act: 'ARMS ACT, 1959', sections: '25 (1-B)(a), 8' },
  ]);
});

test('splits semicolon-separated actsAndSections and preserves hyphenated sections', () => {
  const raw =
    'IPC, 1860 - 120-B, 279, 336, 420, 467, 468, 471 ; THE PUNJAB EXCISE ACT, 1914 - 61 ; THE MOTOR VEHICLES ACT, 1988 - 181, 192';
  assert.deepEqual(parseActsAndSections(raw), [
    { act: 'IPC, 1860', sections: '120-B, 279, 336, 420, 467, 468, 471' },
    { act: 'THE PUNJAB EXCISE ACT, 1914', sections: '61' },
    { act: 'THE MOTOR VEHICLES ACT, 1988', sections: '181, 192' },
  ]);
});

test('handles entries without " - " separator cleanly', () => {
  assert.deepEqual(parseActsAndSections('BNS 303(2), 317(2)'), [
    { act: 'BNS 303(2), 317(2)', sections: '' },
  ]);
});
