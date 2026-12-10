import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isInterviewTitle, planYouthScheduleSync, titleNamesMember } from '../shared/youthScheduleSync';

const eva = { first_name: 'Alex', last_name: 'Sample' };
const members = new Map([[202, eva]]);
const row = (over = {}) => ({ id: 98, ward_member_id: 202, last_interview_datetime: '', next_interview_date: '', ...over });

test('titles that name the youth match, group titles do not', () => {
  assert.equal(titleNamesMember('Alex Sample', eva), true);
  assert.equal(titleNamesMember('Sample, Alex', eva), true);
  assert.equal(titleNamesMember('Interview: Alex Sample (6 month)', eva), true);
  assert.equal(titleNamesMember('3 Sample children recommends', eva), false);
  assert.equal(titleNamesMember('Alexis Sample', eva), false);
});

test('a past appointment becomes Last interview', () => {
  const u = planYouthScheduleSync([row()], members, [{ date: '2026-12-06', title: 'Alex Sample' }], '2026-12-07');
  assert.deepEqual(u, [{ id: 98, last_interview_datetime: '2026-12-06' }]);
});

test('a future appointment sets Next; once passed, Next clears', () => {
  const entries = [{ date: '2026-12-13', title: 'Alex Sample' }];
  assert.deepEqual(planYouthScheduleSync([row()], members, entries, '2026-12-07'), [{ id: 98, next_interview_date: '2026-12-13' }]);
  assert.deepEqual(
    planYouthScheduleSync([row({ next_interview_date: '2026-12-13' })], members, entries, '2026-12-14'),
    [{ id: 98, last_interview_datetime: '2026-12-13', next_interview_date: '' }],
  );
});

test('Last never moves back, Unavailable entries are ignored', () => {
  assert.deepEqual(planYouthScheduleSync([row({ last_interview_datetime: '2026-12-01' })], members,
    [{ date: '2026-11-01', title: 'Alex Sample' }, { date: '2026-12-05', title: 'Alex Sample', kind: 'unavailable' }], '2026-12-07'), []);
});

test('the picked With person counts even when the title has no name', () => {
  const u = planYouthScheduleSync([row()], members, [{ date: '2026-12-06', title: 'Recommend', ward_member_id: 202 }, { date: '2026-12-05', title: 'Other', ward_member_id: 999 }], '2026-12-07');
  assert.deepEqual(u, [{ id: 98, last_interview_datetime: '2026-12-06' }]);
});

test('appointments for other events are not interviews', () => {
  assert.equal(isInterviewTitle('Alex Sample setting apart'), false);
  assert.equal(isInterviewTitle('Alex Sample Temple Trip'), false);
  assert.equal(isInterviewTitle('Alex Sample farewell'), false);
  assert.equal(isInterviewTitle('Alex Sample'), true);
  assert.equal(isInterviewTitle('Interview: Alex Sample (6 month)'), true);
  assert.equal(isInterviewTitle('Alex Sample baptism recommend'), true);
  assert.equal(isInterviewTitle('Alex Sample patriarchal blessing interview'), true);
  const u = planYouthScheduleSync([row({ last_interview_datetime: '2026-11-01' })], members,
    [{ date: '2026-12-06', title: 'Alex Sample setting apart' }, { date: '2026-12-05', title: 'Open house', ward_member_id: 202 }], '2026-12-07');
  assert.deepEqual(u, []);
});
