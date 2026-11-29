import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isYouthAge, isYouthCallingName, isYouthEntry, presidencyEntries, QUORUM_PRESIDENCIES, youthPresidencies } from '../shared/youthCallings';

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
  assert.equal(isYouthCallingName('Builders of Faith President'), true);
  assert.equal(isYouthCallingName('Gatherers of Light Second Counselor', 'Young Women'), true);
  assert.equal(isYouthCallingName('Bright Hope Secretary', 'Young Women'), true);
  assert.equal(isYouthCallingName('Priests Quorum President'), false);
  assert.equal(isYouthCallingName('Teachers Quorum Adviser'), false);
  assert.equal(isYouthCallingName('Builders of Faith Adviser'), false);
  assert.equal(isYouthCallingName('Young Women President', 'Young Women'), false);
  assert.equal(isYouthCallingName('Elders Quorum Secretary'), false);
  assert.equal(isYouthCallingName('Primary President'), false);
});

test('entries: member age decides, else the calling name', () => {
  assert.equal(isYouthEntry({ birth_date: '1980-01-01' }, 'Deacons Quorum Secretary', '2027-01-01'), false);
  assert.equal(isYouthEntry({ birth_date: '2013-03-01' }, 'Primary Teacher', '2027-01-01'), true);
  assert.equal(isYouthEntry(null, 'Teachers Quorum President', '2027-01-01'), true);
  assert.equal(isYouthEntry(null, 'Primary Teacher', '2027-01-01'), false);
});

test('youth presidencies include each Young Women class LCR lists', () => {
  const groups = youthPresidencies([
    { calling: 'Builders of Faith President', organization: 'Young Women' },
    { calling: 'Messengers of Hope Adviser', organization: 'Young Women' },
    { calling: 'Young Women President', organization: 'Young Women' },
    { calling: 'Deacons Quorum Adviser', organization: 'Aaronic Priesthood Quorums' },
  ]);
  assert.deepEqual(groups.map(g => g.name), ['Deacons Quorum', 'Teachers Quorum', 'Priests Quorum', 'Builders of Faith', 'Messengers of Hope']);
});

test('presidencyEntries: every position, blank names filled in later, unchanged people kept', () => {
  const deacons = QUORUM_PRESIDENCIES[0];
  assert.deepEqual(presidencyEntries(deacons, [
    { position: 'President', current: 'Doe, Sam', next: 'Roe, Ben' },
    { position: 'First Counselor', current: 'Roe, Ben', next: 'Roe, Ben' },
    { position: 'Second Counselor', current: null, next: '' },
    { position: 'Secretary', current: 'Lee, Tim', next: '' },
  ]), [
    { type: 'Release', member: 'Doe, Sam', calling: 'Deacons Quorum President', notes: '' },
    { type: 'Calling', member: 'Roe, Ben', calling: 'Deacons Quorum President', notes: '' },
    { type: 'Calling', member: '', calling: 'Deacons Quorum Second Counselor', notes: '' },
    { type: 'Release', member: 'Lee, Tim', calling: 'Deacons Quorum Secretary', notes: '' },
    { type: 'Calling', member: '', calling: 'Deacons Quorum Secretary', notes: 'Replacement for Lee, Tim' },
  ]);
});
