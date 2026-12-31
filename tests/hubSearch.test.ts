// Hub search, against the real router and migrations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from './helpers/apiHarness';
import { likePattern, searchWords, snippet, interviewPath, schedulePath } from '../shared/hubSearch';

test('search helpers', () => {
  assert.deepEqual(searchWords('  Sample, Dana '), ['sample', 'dana']);
  assert.equal(likePattern('50%_a'), '%50\\%\\_a%');
  assert.equal(snippet('x'.repeat(200) + ' Dana Sample came by', ['dana'], 10), '…xxxxxxxxx Dana Sample came by');
  assert.equal(interviewPath('Youth 16-17'), '/youth-interviews');
  assert.equal(interviewPath('Limited'), '/temple-interviews');
  assert.equal(interviewPath('Calling'), '/other-interviews');
  assert.equal(schedulePath('["First Counselor"]'), '/counselor-schedule');
  assert.equal(schedulePath('["Bishop","Second Counselor"]'), '/bishop-schedule');
});

test('finds a person across appointments, interviews, callings and notes, in any name order', async () => {
  const api = createApi();
  const bh = api.addUser({ name: 'Casey Tester', hub: 'both' });
  const wc = api.addUser({ name: 'Jo Example', hub: 'wc' });
  const db = api.DB.raw;
  db.prepare("INSERT INTO schedule_entries (calendars, date, start_time, end_time, title, notes) VALUES ('[\"Bishop\"]', '2026-11-02', '19:00', '19:20', 'Interview with Dana Sample', '')").run();
  db.prepare("INSERT INTO schedule_entries (calendars, date, start_time, end_time, title, notes) VALUES ('[\"First Counselor\"]', '2026-12-01', '19:00', '19:20', 'Visit', 'Talked with dana about sample plans')").run();
  db.prepare("INSERT INTO schedule_entries (calendars, date, start_time, end_time, title, notes) VALUES ('[\"Bishop\"]', '2026-12-02', '19:00', '19:20', 'Lee Example', '')").run();
  db.prepare("INSERT INTO interview_pipeline (member, type_of_interview, status, notes) VALUES ('Sample, Dana', 'Endowed Temple Rec', 'Done', '')").run();
  db.prepare("INSERT INTO calling_pipeline (member, calling, status, type, assigned_to, organization) VALUES ('Sample, Dana', 'Ward Clerk', '1. Discussion', 'Calling', '', 'Bishopric')").run();
  db.prepare("INSERT INTO welfare_cases (member_name, help_type, status, notes) VALUES ('Dana Sample', 'Other', 'Open', '')").run();
  db.prepare("INSERT INTO bishopric_agenda_items (meeting_date, item, notes, position) VALUES ('2026-12-07', 'Follow up with Dana Sample', '', 0)").run();

  const res = await api.call('GET', '/api/search?q=Dana%20Sample', { user: bh });
  assert.equal(res.status, 200);
  const groups = res.data.hits.map((h: { group: string }) => h.group);
  assert.equal(groups.filter((g: string) => g === 'appointments').length, 2, 'both word orders, title or notes');
  for (const g of ['interviews', 'callings', 'welfare', 'bishopric']) assert.ok(groups.includes(g), g);
  assert.ok(!res.data.hits.some((h: { title: string }) => h.title === 'Lee Example'));
  const appt = res.data.hits.find((h: { group: string; date: string }) => h.group === 'appointments' && h.date === '2026-12-01');
  assert.equal(appt.path, '/counselor-schedule');
  assert.match(res.data.hits.find((h: { group: string }) => h.group === 'callings').path, /^\/calling-pipeline\?entry=\d+$/);
  assert.equal(res.data.hits.find((h: { group: string }) => h.group === 'interviews').path, '/temple-interviews');
  // Newest first.
  assert.deepEqual([...res.data.hits].map((h: { date: string }) => h.date ?? ''), [...res.data.hits].map((h: { date: string }) => h.date ?? '').sort().reverse());

  // A % in the query is matched literally.
  assert.equal((await api.call('GET', '/api/search?q=%25%25', { user: bh })).data.hits.length, 0);
  // Only the Bishopric hub can search.
  assert.equal((await api.call('GET', '/api/search?q=Dana', { user: wc })).status, 403);
});
