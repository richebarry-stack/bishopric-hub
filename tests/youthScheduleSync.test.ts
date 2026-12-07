import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planYouthScheduleSync, titleNamesMember } from '../shared/youthScheduleSync';

const ava = { first_name: 'Ava', last_name: 'Sample' };
const members = new Map([[202, ava]]);
const row = (over = {}) => ({ id: 98, ward_member_id: 202, last_interview_datetime: '', next_interview_date: '', ...over });

test('titles that name the youth match, group titles do not', () => {
  assert.equal(titleNamesMember('Ava Sample', ava), true);
  assert.equal(titleNamesMember('Sample, Ava', ava), true);
  assert.equal(titleNamesMember('Interview: Ava Sample (6 month)', ava), true);
  assert.equal(titleNamesMember('3 Sample children recommends', ava), false);
  assert.equal(titleNamesMember('Avan Sample', ava), false);
});

test('a past appointment becomes Last interview', () => {
  const u = planYouthScheduleSync([row()], members, [{ date: '2026-12-06', title: 'Ava Sample' }], '2026-12-07');
  assert.deepEqual(u, [{ id: 98, last_interview_datetime: '2026-12-06' }]);
});

test('a future appointment sets Next; once passed, Next clears', () => {
  const entries = [{ date: '2026-12-13', title: 'Ava Sample' }];
  assert.deepEqual(planYouthScheduleSync([row()], members, entries, '2026-12-07'), [{ id: 98, next_interview_date: '2026-12-13' }]);
  assert.deepEqual(
    planYouthScheduleSync([row({ next_interview_date: '2026-12-13' })], members, entries, '2026-12-14'),
    [{ id: 98, last_interview_datetime: '2026-12-13', next_interview_date: '' }],
  );
});

test('Last never moves back, Unavailable entries are ignored', () => {
  assert.deepEqual(planYouthScheduleSync([row({ last_interview_datetime: '2026-12-01' })], members,
    [{ date: '2026-11-01', title: 'Ava Sample' }, { date: '2026-12-05', title: 'Ava Sample', kind: 'unavailable' }], '2026-12-07'), []);
});
