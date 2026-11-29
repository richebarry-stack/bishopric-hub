import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HIGH_COUNCILOR, nextRotationIndex, planRotation, roleHolder, rotationRoleOptions, sundaysBetween } from '../shared/bishopricRotation';

const people = {
  callings: [
    { calling: 'Bishopric First Counselor', ward_member_id: 1 },
    { calling: 'Bishop', ward_member_id: 2 },
    { calling: 'Ward Clerk', ward_member_id: 3 },
    { calling: 'Primary Teacher', ward_member_id: 3 },
  ],
  members: [
    { id: 1, first_name: 'Daniel James', last_name: 'Doe', preferred_first_name: 'Dan', active: 1 },
    { id: 2, first_name: 'Sam', last_name: 'Roe', active: 1 },
    { id: 3, first_name: 'Al', last_name: 'Poe', active: 0 },
  ],
  users: [{ name: 'Tom Hale', church_role: 'High Councilor' }],
};

test('role options: bishopric and clerk callings in order, then High Councilor', () => {
  assert.deepEqual(rotationRoleOptions(people.callings), ['Bishop', 'Bishopric First Counselor', 'Ward Clerk', HIGH_COUNCILOR]);
});

test('roleHolder uses preferred names, skips inactive members, and the hub for High Councilor', () => {
  assert.equal(roleHolder('Bishopric First Counselor', people), 'Dan Doe');
  assert.equal(roleHolder('Ward Clerk', people), null);
  assert.equal(roleHolder(HIGH_COUNCILOR, people), 'Tom Hale');
});

test('sundaysBetween', () => {
  assert.deepEqual(sundaysBetween('2027-01-01', '2027-01-20'), ['2027-01-03', '2027-01-10', '2027-01-17']);
  assert.equal(sundaysBetween('2027-01-01', '2027-12-31').length, 52);
});

test('planRotation: one shared order, three different roles each week', () => {
  const roles = ['A', 'B', 'C', 'D'];
  assert.equal(nextRotationIndex(roles, 'D'), 0);
  assert.equal(nextRotationIndex(roles, 'B'), 2);
  assert.equal(nextRotationIndex(roles, null), 0);
  assert.deepEqual(planRotation(2, roles, 3), [
    { opening_prayer_role: 'D', closing_prayer_role: 'A', handbook_training_role: 'B' },
    { opening_prayer_role: 'A', closing_prayer_role: 'B', handbook_training_role: 'C' },
  ]);
});
