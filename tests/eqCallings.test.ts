import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isEldersQuorumHandled } from '../shared/eqCallings';

test('elders quorum handles its callings except the president and counselors', () => {
  assert.equal(isEldersQuorumHandled('Elders Quorum Secretary', 'Elders Quorum'), true);
  assert.equal(isEldersQuorumHandled('Elders Quorum Teacher', 'Elders Quorum'), true);
  assert.equal(isEldersQuorumHandled('**Elders Quorum Activity Coordinator**', ''), true);
  assert.equal(isEldersQuorumHandled('Ministering Secretary', 'Elders Quorum'), true);
  assert.equal(isEldersQuorumHandled('Elders Quorum President', 'Elders Quorum'), false);
  assert.equal(isEldersQuorumHandled('Elders Quorum First Counselor', 'Elders Quorum'), false);
  assert.equal(isEldersQuorumHandled('elders quorum second counselor', 'Elders Quorum'), false);
});

test('other organizations are not elders quorum callings', () => {
  assert.equal(isEldersQuorumHandled('Relief Society Secretary', 'Relief Society'), false);
  assert.equal(isEldersQuorumHandled('Ward Clerk', 'Bishopric and Clerks'), false);
  assert.equal(isEldersQuorumHandled('Deacons Quorum Secretary', 'Aaronic Priesthood'), false);
  assert.equal(isEldersQuorumHandled('Stake Elders Quorum Adviser', 'Stake'), false);
  assert.equal(isEldersQuorumHandled('', 'Elders Quorum'), false);
  assert.equal(isEldersQuorumHandled(null, null), false);
});
