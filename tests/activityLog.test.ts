import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityRowsForUpdate, summarizeWeek, sinceLastSunday, type ActivityRow } from '../shared/activityLog';

const row = (over: Partial<ActivityRow>): ActivityRow => ({
  table_name: 'calling-pipeline', record_id: 1, label: 'Sample, Alex — Ward Clerk', detail: 'Calling', field: 'status',
  old_value: '', new_value: '', changed_at: '2026-12-07T10:00:00Z', changed_by: 'Bishop', ...over,
});

test('updates log only tracked fields that changed', () => {
  const before = { id: 1, member: 'Sample, Alex', calling: 'Ward Clerk', type: 'Calling', status: '6. Sustained', notes: '' };
  const rows = activityRowsForUpdate('calling-pipeline', 1, before, { status: '7. Set apart', notes: 'x' }, 'Bishop', 'now');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].label, 'Sample, Alex — Ward Clerk');
  assert.equal(rows[0].new_value, '7. Set apart');
  assert.deepEqual(activityRowsForUpdate('calling-pipeline', 1, before, { status: '6. Sustained' }, 'Bishop', 'now'), []);
  assert.deepEqual(activityRowsForUpdate('welfare-cases', 1, before, { status: 'x' }, 'Bishop', 'now'), []);
});

test('the week groups progress and skips early stages and bookkeeping', () => {
  const groups = summarizeWeek([
    row({ old_value: '6. Sustained', new_value: '7. Set apart' }),
    row({ record_id: 2, old_value: '3. Approved and assigned', new_value: '4. Called & accepted' }),
    row({ record_id: 3, old_value: '1. Discussion', new_value: '2. Pray about' }),
    row({ record_id: 4, old_value: '7. Set apart', new_value: '8. Calling complete' }),
    row({ record_id: 0, label: 'Sample, Jo — Teacher', old_value: '', new_value: '12. Released', detail: 'Release' }),
    row({ table_name: 'interview-pipeline', record_id: 9, label: 'Sample, Sam', detail: 'Youth 12-15', field: 'last_interview_datetime', old_value: '', new_value: '2026-12-06' }),
    row({ table_name: 'tasks', record_id: 5, label: 'Call the stake', field: 'done', old_value: '0', new_value: '1' }),
  ]);
  assert.deepEqual(groups.map(g => g.title), ['Callings', 'Releases', 'Interviews', 'Action items done']);
  assert.deepEqual(groups[0].lines.map(l => l.text), [
    'Alex Sample was set apart as Ward Clerk',
    'Alex Sample accepted the call as Ward Clerk',
  ]);
  assert.deepEqual(groups[1].lines.map(l => l.text), ['Jo Sample was released as Teacher']);
  assert.deepEqual(groups[2].lines.map(l => l.text), ['Sam Sample had a youth interview']);
});

test('the week starts last Sunday (a week back on a Sunday)', () => {
  assert.equal(sinceLastSunday(new Date(2026, 11, 7, 9)).getDate(), 6);   // Monday → Sun Dec 6
  assert.equal(sinceLastSunday(new Date(2026, 11, 13, 9)).getDate(), 6);  // Sunday → previous Sunday
});
