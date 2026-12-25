import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityRowsForUpdate, summarizeWeek, weekWindow, type ActivityRow } from '../shared/activityLog';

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

test('the week shows calls accepted, settings apart and releases extended, and skips the rest', () => {
  const groups = summarizeWeek([
    row({ old_value: '6. Sustained', new_value: '7. Set apart' }),
    row({ record_id: 2, old_value: '3. Approved and assigned', new_value: '4. Called & accepted' }),
    row({ record_id: 3, old_value: '1. Discussion', new_value: '2. Pray about' }),
    row({ record_id: 4, old_value: '7. Set apart', new_value: '8. Calling complete' }),
    row({ record_id: 6, old_value: '4. Called & accepted', new_value: '6. Sustained' }),
    row({ record_id: 0, label: 'Sample, Jo — Teacher', old_value: '', new_value: '12. Released', detail: 'Release' }),
    row({ record_id: 20, label: 'Sample, Lee — Nursery Leader', old_value: '10. Need to release', new_value: '11. Need to thank at pulpit', detail: 'Release' }),
    row({ record_id: 20, label: 'Sample, Lee — Nursery Leader', old_value: '11. Need to thank at pulpit', new_value: '12. Released', detail: 'Release', changed_at: '2026-12-08T10:00:00Z' }),
    row({ record_id: 21, label: 'Sample, Eva — Builders of Faith President', old_value: '11.5 Release in class/quorum', new_value: '12. Released', detail: 'Release' }),
    row({ table_name: 'interview-pipeline', record_id: 9, label: 'Sample, Sam', detail: 'Youth 12-15', field: 'last_interview_datetime', old_value: '', new_value: '2026-12-06' }),
    row({ table_name: 'tasks', record_id: 5, label: 'Call the stake', field: 'done', old_value: '0', new_value: '1' }),
  ]);
  assert.deepEqual(groups.map(g => g.title), ['Callings', 'Releases', 'Action items done']);
  assert.deepEqual(groups[0].lines.map(l => l.text), [
    'Alex Sample was set apart as Ward Clerk',
    'Alex Sample accepted the call as Ward Clerk',
  ]);
  // Newest first: Lee's release (Dec 8) comes before Eva's (Dec 7).
  assert.deepEqual(groups[1].lines.map(l => l.text), [
    'Lee Sample was extended a release as Nursery Leader',
    'Eva Sample was extended a release as Builders of Faith President',
  ]);
});

test('each section is newest first and names whoever made the change most recently', () => {
  const groups = summarizeWeek([
    row({ record_id: 1, old_value: '6. Sustained', new_value: '7. Set apart', changed_at: '2026-12-07T10:00:00Z', changed_by: 'Counselor' }),
    row({ record_id: 2, label: 'Sample, Jo — Teacher', old_value: '3. Approved and assigned', new_value: '4. Called & accepted', changed_at: '2026-12-09T10:00:00Z', changed_by: 'Clerk' }),
    // The same change made twice: the later one's person is listed.
    row({ record_id: 1, old_value: '6. Sustained', new_value: '7. Set apart', changed_at: '2026-12-10T10:00:00Z', changed_by: 'Bishop' }),
  ]);
  assert.deepEqual(groups[0].lines.map(l => [l.text, l.by]), [
    ['Alex Sample was set apart as Ward Clerk', 'Bishop'],
    ['Jo Sample accepted the call as Teacher', 'Clerk'],
  ]);
});

test('the week starts at the latest Sunday midnight and runs to the next', () => {
  const sunday = weekWindow(undefined, new Date(2026, 11, 20, 9));  // Sun Dec 20: starts today
  assert.deepEqual(sunday, { start: new Date(2026, 11, 20), end: new Date(2026, 11, 27) });
  assert.deepEqual(weekWindow(undefined, new Date(2026, 11, 26, 23)), sunday); // Saturday: same week
  assert.deepEqual(weekWindow(undefined, new Date(2026, 11, 19, 23)), { start: new Date(2026, 11, 13), end: new Date(2026, 11, 20) }); // the Saturday before
});

test('the week can start on another day and hour, and moves on once that time passes', () => {
  const s = { weekday: 'Wed', hour: 19 };
  assert.deepEqual(weekWindow(s, new Date(2026, 11, 13, 9)), { start: new Date(2026, 11, 9, 19), end: new Date(2026, 11, 16, 19) });  // Sunday
  assert.deepEqual(weekWindow(s, new Date(2026, 11, 16, 18)), { start: new Date(2026, 11, 9, 19), end: new Date(2026, 11, 16, 19) }); // Wed, before 7 PM
  assert.deepEqual(weekWindow(s, new Date(2026, 11, 16, 19)), { start: new Date(2026, 11, 16, 19), end: new Date(2026, 11, 23, 19) }); // Wed, at 7 PM: starts over
});

test('the week keeps its hour across a daylight-saving change', () => {
  const w = weekWindow({ weekday: 'Sun', hour: 0 }, new Date(2026, 2, 10, 9)); // Tue after the US spring change
  assert.equal(w.start.getHours(), 0);
  assert.equal(w.end.getHours(), 0);
});

test('LCR changes get their own section, except ones the hub already shows', () => {
  const lcr = (over: Partial<ActivityRow>) => row({ changed_by: 'LCR sync', detail: '', old_value: '', ...over });
  const groups = summarizeWeek([
    row({ label: 'Sample, Alex — Ward Clerk', old_value: '4. Called & accepted', new_value: '6. Sustained' }),
    lcr({ table_name: 'lcr-calling', record_id: 7, label: 'Sample, Alexander — Ward Clerk', field: 'calling', new_value: 'sustained' }),
    lcr({ table_name: 'lcr-calling', record_id: 8, label: 'Doe, Pat — Primary Teacher Custom Calling', field: 'calling', new_value: 'sustained, set apart' }),
    lcr({ table_name: 'lcr-calling', record_id: 9, label: 'Roe, Kim — Nursery Leader', field: 'calling', new_value: 'released' }),
    lcr({ table_name: 'lcr-ordinance', record_id: 10, label: 'Sam Young', field: 'ordinance', new_value: 'Deacon' }),
    lcr({ table_name: 'lcr-ordinance', record_id: 11, label: 'Lee Elm', field: 'ordinance', new_value: 'Elder' }),
    lcr({ table_name: 'lcr-missionary', record_id: 12, label: 'Oak, Jo', field: 'status', new_value: 'Assignment Made' }),
    lcr({ table_name: 'lcr-move', label: 'Sam and Jo Parker (from Riverside Ward, Nov 2)', field: 'move', new_value: 'move_in' }),
  ]);
  // Sustainings and releases are left out, in the hub's list and LCR's.
  assert.deepEqual(groups.map(g => g.title), ['Updated in LCR']);
  assert.deepEqual(groups[0].lines.map(l => l.text), [
    'Pat Doe was set apart as Primary Teacher',
    'Sam Young’s ordination as a deacon was recorded in LCR',
    'Lee Elm’s ordination as an elder was recorded in LCR',
    'Jo Oak received a mission call',
    'Sam and Jo Parker moved in (from Riverside Ward, Nov 2)',
  ]);
});

test('an elders quorum release shows as extended when it moves to Released', () => {
  const groups = summarizeWeek([
    row({ record_id: 30, label: 'Sample, Pat — Elders Quorum Teacher', old_value: '2. Pray about', new_value: '11.7 Release in elders quorum', detail: 'Release' }),
    row({ record_id: 30, label: 'Sample, Pat — Elders Quorum Teacher', old_value: '11.7 Release in elders quorum', new_value: '12. Released', detail: 'Release' }),
    row({ record_id: 31, label: 'Sample, Chris — Elders Quorum Secretary', old_value: '2. Pray about', new_value: '5.5 With elders quorum' }),
  ]);
  assert.deepEqual(groups.map(g => g.title), ['Releases']);
  assert.deepEqual(groups[0].lines.map(l => l.text), ['Pat Sample was extended a release as Elders Quorum Teacher']);
});
