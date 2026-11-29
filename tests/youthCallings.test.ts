import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isYouthAge, isYouthCallingName, isYouthEntry } from '../shared/youthCallings';

test('youth age: January of the year they turn 12 until 18', () => {
  assert.equal(isYouthAge('2015-12-31', '2027-01-01'), true); // 11, turns 12 this year
  assert.equal(isYouthAge('2015-12-31', '2026-12-30'), false); // 10, turns 11 this year
  assert.equal(isYouthAge('2009-06-01', '2027-05-31'), true); // 17
  assert.equal(isYouthAge('2009-06-01', '2027-06-01'), false); // 18
  assert.equal(isYouthAge(null, '2027-01-01'), false);
});

test('youth calling names', () => {
  assert.equal(isYouthCallingName('Deacons Quorum Secretary'), true);
  assert.equal(isYouthCallingName('Priests Quorum First Assistant'), true);
  assert.equal(isYouthCallingName('Young Women Class President'), true);
  assert.equal(isYouthCallingName('Priests Quorum President'), false);
  assert.equal(isYouthCallingName('Teachers Quorum Adviser'), false);
  assert.equal(isYouthCallingName('Elders Quorum Secretary'), false);
});

test('entries: member age decides, else the calling name', () => {
  assert.equal(isYouthEntry({ birth_date: '1980-01-01' }, 'Deacons Quorum Secretary', '2027-01-01'), false);
  assert.equal(isYouthEntry({ birth_date: '2013-03-01' }, 'Primary Teacher', '2027-01-01'), true);
  assert.equal(isYouthEntry(null, 'Teachers Quorum President', '2027-01-01'), true);
  assert.equal(isYouthEntry(null, 'Primary Teacher', '2027-01-01'), false);
});
