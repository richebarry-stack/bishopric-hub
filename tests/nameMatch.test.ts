import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchRosterMember } from '../functions/api/nameMatch';

const roster = [
  { id: 1, first_name: 'Cole James', last_name: 'Quill', extra: 'kept' },
  { id: 2, first_name: 'Drew', last_name: 'Tanner', extra: 'kept' },
];

test('matches "First Last" and "Last, First" names to the roster', () => {
  assert.equal(matchRosterMember('Quill, Cole James', roster)?.id, 1);
  assert.equal(matchRosterMember('Drew Tanner', roster)?.id, 2);
  assert.equal(matchRosterMember('Cole Quill', roster)?.extra, 'kept');
  assert.equal(matchRosterMember('Someone Else', roster), null);
});
