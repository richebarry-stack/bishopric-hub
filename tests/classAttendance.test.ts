import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNotAttending, previousQuarterStart, quarterLabel, type AttendanceMember } from '../shared/classAttendance';

test('previousQuarterStart and quarterLabel', () => {
  assert.equal(previousQuarterStart('2026-11-28'), '2026-07-01');
  assert.equal(previousQuarterStart('2026-10-01'), '2026-07-01');
  assert.equal(previousQuarterStart('2027-01-04'), '2026-10-01');
  assert.equal(previousQuarterStart('2027-03-31'), '2026-10-01');
  assert.equal(previousQuarterStart('2027-04-01'), '2027-01-01');
  assert.equal(quarterLabel('2026-07-01'), 'Jul–Sep 2026');
});

const SYNCED = '2026-11-28T14:00:00Z';
let id = 0;
const m = (first: string, last: string, extra: Partial<AttendanceMember> = {}): AttendanceMember =>
  ({ id: ++id, first_name: first, last_name: last, class_roll_synced_at: SYNCED, ...extra });

test('households are listed when anyone in them was not present since the quarter began', () => {
  const head = 'Smith, John';
  const members = [
    m('John', 'Smith', { head_of_house: head, household_position: 'Primary Household Contact', phone: '480-555-0101',
      address_street1: '1 Main St', address_city: 'Gilbert', address_state: 'Arizona', address_postal: '85296', class_last_present: '2026-05-03' }),
    m('Jane', 'Smith', { head_of_house: head, household_position: 'Spouse of Head of House', phone: '480-555-0102' }),
    m('Kid', 'Smith', { head_of_house: head, household_position: 'Son', class_last_present: '2026-06-28' }),
    // Lee household: a child came in August, but Ann and Cy (a different last name) haven't.
    m('Ann', 'Lee', { head_of_house: 'Lee, Ann', household_position: 'Primary Household Contact', class_last_present: '2026-03-01' }),
    m('Bo', 'Lee', { head_of_house: 'Lee, Ann', household_position: 'Son', class_last_present: '2026-08-09' }),
    m('Cy', 'Taylor', { head_of_house: 'Lee, Ann', household_position: 'Other' }),
    // Kim household: everyone came, so it isn't listed.
    m('Jo', 'Kim', { head_of_house: 'Kim, Jo', household_position: 'Primary Household Contact', class_last_present: '2026-09-06' }),
    // Not on the class rolls, or out of the ward: ignored.
    m('Gone', 'Away', { class_roll_synced_at: null }),
    m('Out', 'Ofward', { out_of_ward: 1 }),
    // Single member with no household recorded and no attendance at all.
    m('Sam', 'Solo', { phone: null }),
  ];
  const list = buildNotAttending(members, '2026-07-01');
  assert.deepEqual(list.map(h => h.name), ['Lee, Ann', 'Smith, John', 'Solo, Sam']);
  const lee = list[0];
  assert.equal(lee.some_attending, true);
  assert.deepEqual(lee.members, ['Ann', 'Bo', 'Cy Taylor']);
  assert.deepEqual(lee.absent, ['Ann', 'Cy Taylor']);
  assert.deepEqual(lee.present, ['Bo']);
  assert.equal(lee.last_present, '2026-03-01');
  const smith = list[1];
  assert.equal(smith.some_attending, false);
  assert.deepEqual(smith.members, ['John', 'Jane', 'Kid']);
  assert.deepEqual(smith.address, ['1 Main St', 'Gilbert, Arizona 85296']);
  assert.equal(smith.phone, '480-555-0101');
  assert.equal(smith.last_present, '2026-06-28');
  assert.equal(list[2].last_present, null);
  assert.equal(list[2].phone, null);
});

test('phone falls back to the spouse, never to a child', () => {
  const head = 'Ray, Tom';
  const list = buildNotAttending([
    m('Tom', 'Ray', { head_of_house: head, household_position: 'Primary Household Contact' }),
    m('Liz', 'Ray', { head_of_house: head, household_position: 'Daughter', phone: '555-0199' }),
  ], '2026-07-01');
  assert.equal(list[0].phone, null);
  const list2 = buildNotAttending([
    m('Tom', 'Ray', { head_of_house: head, household_position: 'Primary Household Contact' }),
    m('Meg', 'Ray', { head_of_house: head, household_position: 'Spouse of Head of House', phone: '555-0123' }),
  ], '2026-07-01');
  assert.equal(list2[0].phone, '555-0123');
});

test('anyone 9 or older who is not baptized is noted as not a member', () => {
  const head = 'Ray, Tom';
  const list = buildNotAttending([
    m('Tom', 'Ray', { head_of_house: head, household_position: 'Primary Household Contact', baptized: 0, birth_date: '1980-02-02' }),
    m('Liz', 'Ray', { head_of_house: head, household_position: 'Daughter', baptized: 0, birth_date: '2020-02-02' }),
    m('Ann', 'Ray', { head_of_house: head, household_position: 'Daughter', baptized: 1, birth_date: '2010-02-02' }),
  ], '2026-07-01', '2026-12-10');
  assert.deepEqual(list[0].members, ['Tom (not a member)', 'Ann', 'Liz']);
});
