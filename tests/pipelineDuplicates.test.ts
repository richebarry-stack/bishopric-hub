import test from 'node:test';
import assert from 'node:assert/strict';
import { findDuplicates } from '../shared/pipelineDuplicates';

const row = (id: number, memberKey: string, calling: string, type = 'Calling', status = '1. Discussion') => ({ id, memberKey, calling, type, status });

test('same person, same calling, same type, both open → duplicates', () => {
  const d = findDuplicates([row(1, 'm:5', 'Primary Teacher'), row(2, 'm:5', ' primary  teacher '), row(3, 'm:5', 'Primary Teacher', 'Release')]);
  assert.deepEqual(d.get(1), [2]);
  assert.deepEqual(d.get(2), [1]);
  assert.equal(d.has(3), false);
});

test('two open releases from the same calling are duplicates', () => {
  const d = findDuplicates([row(1, 'n:dana sample', 'Ward Clerk', 'Release', '9. In release discussion'), row(2, 'n:dana sample', 'Ward Clerk', 'Release', '11. Release')]);
  assert.deepEqual(d.get(1), [2]);
});

test('complete, declined, unnamed and different callings are not duplicates', () => {
  const d = findDuplicates([
    row(1, 'm:5', 'Primary Teacher'), row(2, 'm:5', 'Primary Teacher', 'Calling', '8. Calling complete'),
    row(3, 'm:5', 'Primary Teacher', 'Calling', '14. Declined'), row(4, 'm:5', 'Ward Clerk'),
    row(5, '', 'Ward Clerk'), row(6, '', 'Ward Clerk'),
  ]);
  assert.equal(d.size, 0);
});
