import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitOrdinanceChanges } from '../shared/ordinanceChanges';

test('ordinance change list: returned-missionary changes are split out', () => {
  const r = splitOrdinanceChanges([
    'Jon Out (no longer a returned missionary)',
    'Ann Doe (Baptized → Baptized 2026-11; now a returned missionary)',
    'Cal New (first ordinance record from LCR)',
    'Odd entry without details',
  ]);
  assert.deepEqual(r.ordinances, ['Ann Doe (Baptized → Baptized 2026-11)', 'Cal New (first ordinance record from LCR)', 'Odd entry without details']);
  assert.deepEqual(r.returnedMissionary, ['Jon Out (no longer a returned missionary)', 'Ann Doe (now a returned missionary)']);
  assert.equal(r.missionaryOnly, 1);
});
