// API route tests: the real router against an in-memory database built from migrations/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from './helpers/apiHarness';
import { hashPasswordSecure } from '../functions/api/_lib/passwords';

const FUTURE = '2099-03-02';
const PAST = '2000-03-06';

test('auth: login sets a session cookie, /auth/me reads it, bad password is refused', async () => {
  const api = createApi();
  api.addUser({ name: 'Pat Clerk', email: 'pat@example.test', church_role: 'Ward Clerk', password_hash: await hashPasswordSecure('right-pass') });

  const bad = await api.call('POST', '/api/auth/login', { body: { email: 'pat@example.test', password: 'wrong' } });
  assert.equal(bad.status, 401);

  const ok = await api.call('POST', '/api/auth/login', { body: { email: ' PAT@example.test ', password: 'right-pass' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.name, 'Pat Clerk');
  const cookie = (ok.headers.get('Set-Cookie') || '').split(';')[0];
  assert.match(cookie, /^session=/);

  const me = await api.call('GET', '/api/auth/me', { user: { id: 0, cookie } });
  assert.equal(me.data.user.email, 'pat@example.test');
});

test('requests without a session are refused; unknown tables are 404', async () => {
  const api = createApi();
  assert.equal((await api.call('GET', '/api/tasks')).status, 401);
  assert.equal((await api.call('GET', '/api/welfare-cases')).status, 401);
  const u = api.addUser();
  assert.equal((await api.call('GET', '/api/no-such-table', { user: u })).status, 404);
});

test('hub access: Welfare is Bishopric hub only', async () => {
  const api = createApi();
  const bishopric = api.addUser({ church_role: 'Second Counselor', hub: 'both' });
  const wc = api.addUser({ church_role: 'Relief Society President', hub: 'wc' });
  const yc = api.addUser({ church_role: 'Young Women President', hub: 'yc' });
  const cal = api.addUser({ church_role: 'Ward Bulletin Specialist', hub: 'cal' });

  const created = await api.call('POST', '/api/welfare-cases', { user: bishopric, body: { member_name: 'Doe Family', status: 'Open' } });
  assert.equal(created.status, 201);
  assert.equal((await api.call('GET', '/api/welfare-cases', { user: bishopric })).data.length, 1);
  for (const user of [wc, yc, cal]) {
    assert.equal((await api.call('GET', '/api/welfare-cases', { user })).status, 403);
    assert.equal((await api.call('POST', '/api/welfare-cases', { user, body: { member_name: 'X' } })).status, 403);
  }
});

test('hub access: Ward Council gets full CRUD on its tables and read-only on shared ones', async () => {
  const api = createApi();
  const wc = api.addUser({ name: 'Wren Council', church_role: 'Elders Quorum President', hub: 'wc' });

  const care = await api.call('POST', '/api/member-care', { user: wc, body: { name: 'New Family', kind: 'Move-in' } });
  assert.equal(care.status, 201);
  assert.equal(care.data.created_by, 'Wren Council');
  assert.equal((await api.call('DELETE', `/api/member-care/${care.data.id}`, { user: wc })).status, 200);

  assert.equal((await api.call('GET', '/api/yc-discussion-topics', { user: wc })).status, 200);
  assert.equal((await api.call('POST', '/api/yc-discussion-topics', { user: wc, body: { organization: 'Priests Quorum' } })).status, 403);
  assert.equal((await api.call('GET', '/api/homebound-sacrament', { user: wc })).status, 403);

  // Sacrament themes are readable, but never with ward or stake business.
  api.DB.raw.prepare("INSERT INTO sacrament_themes (meeting_date, theme, ward_business) VALUES ('2099-03-01', 'Faith', 'Confidential release')").run();
  const themes = await api.call('GET', '/api/sacrament-themes', { user: wc });
  assert.equal(themes.data[0].theme, 'Faith');
  assert.equal('ward_business' in themes.data[0], false);
});

test('hub access: Ward Council only sees tasks shared with the Ward Council', async () => {
  const api = createApi();
  const bishopric = api.addUser({ hub: 'both' });
  const wc = api.addUser({ hub: 'wc', church_role: 'Primary President' });
  const privateTask = await api.call('POST', '/api/tasks', { user: bishopric, body: { task: 'Bishopric only', share_with: '' } });
  await api.call('POST', '/api/tasks', { user: bishopric, body: { task: 'Shared', share_with: 'Ward Council' } });

  const seen = await api.call('GET', '/api/tasks', { user: wc });
  assert.deepEqual(seen.data.map((t: { task: string }) => t.task), ['Shared']);
  assert.equal((await api.call('GET', `/api/tasks/${privateTask.data.id}`, { user: wc })).status, 403);

  const added = await api.call('POST', '/api/tasks', { user: wc, body: { task: 'From WC' } });
  assert.equal(added.data.share_with, 'Ward Council');

  // Anyone who can edit the item can add notes to it.
  const noted = await api.call('PUT', `/api/tasks/${added.data.id}`, { user: wc, body: { notes: 'Called the family' } });
  assert.equal(noted.status, 200);
  const bishopricNote = await api.call('PUT', `/api/tasks/${privateTask.data.id}`, { user: bishopric, body: { notes: 'Waiting on reply' } });
  assert.equal(bishopricNote.status, 200);
  const all = await api.call('GET', '/api/tasks', { user: wc });
  assert.equal(all.data.find((t: { id: number }) => t.id === added.data.id).notes, 'Called the family');
});

test('hub access: Calendar hub roles and youth calendar guests are limited to their pages', async () => {
  const api = createApi();
  const music = api.addUser({ church_role: 'Music Coordinator', hub: 'cal' });
  const bulletin = api.addUser({ church_role: 'Ward Bulletin Specialist', hub: 'cal' });
  assert.equal((await api.call('GET', '/api/sacrament-music', { user: music })).status, 200);
  assert.equal((await api.call('GET', '/api/calendaring', { user: music })).status, 403);
  assert.equal((await api.call('GET', '/api/calendaring', { user: bulletin })).status, 200);
  assert.equal((await api.call('GET', '/api/sacrament-music', { user: bulletin })).status, 403);

  const guest = api.addUser({ role: 'guest', church_role: 'yc', hub: 'yc' });
  assert.equal((await api.call('GET', '/api/youth-activities', { user: guest })).status, 200);
  assert.equal((await api.call('POST', '/api/youth-activities', { user: guest, body: { title: 'x' } })).status, 403);
  assert.equal((await api.call('GET', '/api/tasks', { user: guest })).status, 403);
});

test('interview booking: open slots are public, booking is first come and adds an appointment', async () => {
  const api = createApi();
  const exec = api.addUser({ church_role: 'Executive Secretary', hub: 'both' });
  const slot = (await api.call('POST', '/api/interview-slots', { user: exec, body: { calendar: 'Bishop', date: FUTURE, start_time: '18:00', end_time: '18:15', location: 'Office' } })).data;
  await api.call('POST', '/api/interview-slots', { user: exec, body: { calendar: 'Bishop', date: PAST, start_time: '18:00', end_time: '18:15' } });

  const open = await api.call('GET', '/api/interview-booking/public');
  assert.equal(open.status, 200);
  assert.deepEqual(open.data.map((s: { id: number }) => s.id), [slot.id]); // the past slot is never offered
  assert.equal('reserved_by' in open.data[0], false);

  assert.equal((await api.call('POST', `/api/interview-booking/${slot.id}/reserve`, { body: { name: 'Sam', contact: '' } })).status, 400);
  const booked = await api.call('POST', `/api/interview-booking/${slot.id}/reserve`, { body: { name: 'Sam Lee', contact: '555-0100', purpose: 'Temple recommend' } });
  assert.equal(booked.status, 200);
  const again = await api.call('POST', `/api/interview-booking/${slot.id}/reserve`, { body: { name: 'Other', contact: 'x' } });
  assert.equal(again.status, 409);
  assert.equal((await api.call('GET', '/api/interview-booking/public')).data.length, 0);

  const entries = (await api.call('GET', '/api/schedule-entries', { user: exec })).data;
  assert.equal(entries.length, 1);
  assert.equal(entries[0].title, 'Interview: Sam Lee (Temple recommend)');
  assert.equal(entries[0].calendars, '["Bishop"]');

  // Deleting the booked slot removes its appointment too.
  assert.equal((await api.call('DELETE', `/api/interview-slots/${slot.id}`, { user: exec })).status, 200);
  assert.equal((await api.call('GET', '/api/schedule-entries', { user: exec })).data.length, 0);
});

test('interview booking: a slot that overlaps an appointment on that calendar is not offered', async () => {
  const api = createApi();
  const exec = api.addUser({ hub: 'both' });
  const slot = (await api.call('POST', '/api/interview-slots', { user: exec, body: { calendar: 'First Counselor', date: FUTURE, start_time: '19:00', end_time: '19:20' } })).data;
  await api.call('POST', '/api/schedule-entries', { user: exec, body: { calendars: '["First Counselor"]', date: FUTURE, start_time: '19:10', end_time: '19:40', title: 'Visit' } });
  await api.call('POST', '/api/schedule-entries', { user: exec, body: { calendars: '["Bishop"]', date: FUTURE, start_time: '19:00', end_time: '20:00', title: 'Other calendar' } });

  assert.equal((await api.call('GET', '/api/interview-booking/public')).data.length, 0);
  assert.equal((await api.call('POST', `/api/interview-booking/${slot.id}/reserve`, { body: { name: 'A', contact: 'b' } })).status, 409);
});

test('schedule: a Bishop appointment cannot overlap a reserved tithing declaration', async () => {
  const api = createApi();
  const u = api.addUser({ hub: 'both' });
  await api.call('POST', '/api/tithing-declarations', { user: u, body: { date: FUTURE, start_time: '10:00', end_time: '10:10', location: 'Office', reserved_by: 'The Smiths' } });
  const clash = await api.call('POST', '/api/schedule-entries', { user: u, body: { calendars: '["Bishop"]', date: FUTURE, start_time: '10:05', end_time: '10:30', title: 'Meeting' } });
  assert.equal(clash.status, 409);
  assert.match(clash.data.error, /The Smiths/);
  const counselor = await api.call('POST', '/api/schedule-entries', { user: u, body: { calendars: '["Second Counselor"]', date: FUTURE, start_time: '10:05', end_time: '10:30', title: 'Meeting' } });
  assert.equal(counselor.status, 201);
});

test('editing a record someone else just changed returns a conflict', async () => {
  const api = createApi();
  const a = api.addUser({ name: 'A', hub: 'both' });
  const b = api.addUser({ name: 'B', hub: 'both' });
  const row = (await api.call('POST', '/api/funerals', { user: a, body: { deceased_name: 'John Doe' } })).data;
  // A and B both open the record after this save.
  const loaded = (await api.call('PUT', `/api/funerals/${row.id}`, { user: a, body: { deceased_name: 'John Doe' } })).data;
  await new Promise(r => setTimeout(r, 5));
  const first = await api.call('PUT', `/api/funerals/${row.id}`, { user: b, body: { deceased_name: 'John Q. Doe', _base_updated_at: loaded.updated_at } });
  assert.equal(first.status, 200);
  assert.equal(first.data.updated_by, 'B');
  const stale = await api.call('PUT', `/api/funerals/${row.id}`, { user: a, body: { deceased_name: 'Jon Doe', _base_updated_at: loaded.updated_at } });
  assert.equal(stale.status, 409);
  assert.equal(stale.data.current.deceased_name, 'John Q. Doe');
});

test('unknown fields in a request body are dropped instead of reaching SQL', async () => {
  const api = createApi();
  const u = api.addUser({ hub: 'both' });
  const res = await api.call('POST', '/api/funerals', { user: u, body: { deceased_name: 'X', 'bogus) VALUES (1); --': 1 } });
  assert.equal(res.status, 201);
  assert.equal(res.data.deceased_name, 'X');
});

test('patriarchal blessing sync: LCR sets Received and clears it again', async () => {
  const api = createApi();
  const u = api.addUser({ hub: 'both', role: 'admin' });
  api.DB.raw.prepare("INSERT INTO ward_members (first_name, last_name, active, pb_status) VALUES ('Ann', 'Doe', 1, NULL), ('Ben', 'Roe', 1, 'Recommend issued')").run();
  const sync = (rows: unknown) => api.call('POST', '/api/ward-members/sync-patriarchal-blessings', { user: u, body: { rows } });
  const status = () => api.DB.raw.prepare('SELECT first_name, pb_status FROM ward_members ORDER BY first_name').all()
    .map(r => [r.first_name, r.pb_status]);

  const first = await sync([{ name: 'Doe, Ann', received: true }, { name: 'Roe, Ben', received: false }, { name: 'Nobody, Here', received: true }]);
  assert.equal(first.data.updated, 2);
  assert.deepEqual(first.data.unmatched, ['Nobody, Here']);
  assert.deepEqual(status(), [['Ann', 'Received'], ['Ben', null]]);

  await sync([{ name: 'Doe, Ann', received: false }]);
  assert.deepEqual(status(), [['Ann', null], ['Ben', null]]);
});

test('calendar feed: a private token serves the chosen calendars as .ics', async () => {
  const api = createApi();
  const bishop = api.addUser({ name: 'Bishop Hale', church_role: 'Bishop', hub: 'both' });
  const wc = api.addUser({ hub: 'wc' });
  assert.equal((await api.call('PUT', '/api/calendar-feed', { user: wc, body: { calendars: ['Bishop'] } })).status, 403);

  const feed = (await api.call('PUT', '/api/calendar-feed', { user: bishop, body: { calendars: ['Bishop', 'Nonsense'] } })).data;
  assert.deepEqual(feed.calendars, ['Bishop']);
  await api.call('POST', '/api/schedule-entries', { user: bishop, body: { calendars: '["Bishop"]', date: FUTURE, start_time: '07:00', end_time: '07:30', title: 'Youth interview' } });
  await api.call('POST', '/api/schedule-entries', { user: bishop, body: { calendars: '["First Counselor"]', date: FUTURE, start_time: '08:00', end_time: '08:30', title: 'Not mine' } });

  const ics = await api.call('GET', `/api/calendar-feed/ics/${feed.token}.ics`);
  assert.equal(ics.status, 200);
  assert.match(ics.headers.get('Content-Type') || '', /text\/calendar/);
  assert.match(ics.data, /SUMMARY:Youth interview/);
  assert.doesNotMatch(ics.data, /Not mine/);

  const reset = (await api.call('PUT', '/api/calendar-feed', { user: bishop, body: { calendars: ['Bishop'], reset: true } })).data;
  assert.notEqual(reset.token, feed.token);
  assert.equal((await api.call('GET', `/api/calendar-feed/ics/${feed.token}`)).status, 404);
});

test('ordinance sync: every member counted as updated is named in the change list', async () => {
  const api = createApi();
  const u = api.addUser({ hub: 'both', role: 'admin' });
  api.DB.raw.prepare(`INSERT INTO ward_members (first_name, last_name, active, birth_date, baptized, endowed, sealed_to_spouse, household_position, ordinances_synced_at)
    VALUES ('Ann', 'Doe', 1, '1990-01-01', 1, 0, 0, 'Spouse', '2026-01-01'), ('Cal', 'New', 1, '2010-05-05', NULL, NULL, NULL, NULL, NULL)`).run();
  const row = (name: string, birth: string, extra: Record<string, unknown> = {}) => ({
    name, full_name: null, birth_date: birth, baptized: true, baptism_date: null, priesthood_office: null, ordination_date: null,
    endowed: false, endowment_date: null, sealed_to_spouse: false, sealing_date: null, ...extra,
  });
  const res = await api.call('POST', '/api/ward-members/sync-ordinances', { user: u, body: { rows: [
    row('Doe, Ann', '1990-01-01', { head_of_house: 'Doe, Bob', household_position: 'Head of Household', spouse_name: null, returned_missionary: false }),
    row('New, Cal', '2010-05-05'),
  ] } });
  assert.equal(res.data.updated, 2);
  assert.equal(res.data.changed.length, 2);
  assert.ok(res.data.changed.some((c: string) => c.startsWith('Ann Doe (') && c.includes('household details')));
  assert.ok(res.data.changed.includes('Cal New (first ordinance record from LCR)'));
});

test("ordinance sync: LCR's returned-missionary flag is ignored while the member is still serving", async () => {
  const api = createApi();
  const u = api.addUser({ hub: 'both', role: 'admin' });
  api.DB.raw.prepare(`INSERT INTO ward_members (id, first_name, last_name, active, birth_date, returned_missionary, ordinances_synced_at)
    VALUES (501, 'Jon', 'Out', 1, '2007-03-03', 0, '2026-01-01'), (502, 'Ray', 'Home', 1, '2000-04-04', 0, '2026-01-01')`).run();
  api.DB.raw.prepare(`INSERT INTO missionary_pipeline (who, status, ward_member_id, created_at, updated_at)
    VALUES ('Out, Jon', 'Entered the MTC', 501, '2026-01-01', '2026-01-01'), ('Home, Ray', 'Released from Mission Field', 502, '2026-01-01', '2026-01-01')`).run();
  const row = (name: string, birth: string) => ({
    name, full_name: null, birth_date: birth, baptized: true, baptism_date: null, priesthood_office: null, ordination_date: null,
    endowed: false, endowment_date: null, sealed_to_spouse: false, sealing_date: null,
    head_of_house: name, household_position: 'Head of Household', spouse_name: null, returned_missionary: true,
  });
  const res = await api.call('POST', '/api/ward-members/sync-ordinances', { user: u, body: { rows: [row('Out, Jon', '2007-03-03'), row('Home, Ray', '2000-04-04')] } });
  assert.equal(res.status, 200);
  const rm = (id: number) => api.DB.raw.prepare('SELECT returned_missionary FROM ward_members WHERE id = ?').get(id)!.returned_missionary;
  assert.equal(rm(501), 0);
  assert.equal(rm(502), 1);
  assert.ok(!res.data.changed.some((c: string) => c.startsWith('Jon Out') && c.includes('returned missionary')));
  assert.ok(res.data.changed.some((c: string) => c.startsWith('Ray Home') && c.includes('now a returned missionary')));
});

test('class attendance: sync keeps the latest date and the list is Bishopric and Ward Council only', async () => {
  const api = createApi();
  const u = api.addUser({ hub: 'both' });
  const wc = api.addUser({ hub: 'wc' });
  api.DB.raw.prepare(`INSERT INTO ward_members (first_name, last_name, active, gender, head_of_house, household_position, class_last_present, phone)
    VALUES ('Ann', 'Doe', 1, 'F', 'Doe, Ann', 'Primary Household Contact', '2026-12-06', '555-0100'),
           ('Ben', 'Roe', 1, 'M', 'Roe, Ben', 'Primary Household Contact', NULL, NULL)`).run();
  const sync = await api.call('POST', '/api/ward-members/sync-class-attendance', { user: u, body: {
    window_from: '2026-04-01',
    rows: [{ name: 'Doe, Ann', gender: 'F', last_present: '2026-05-03' }, { name: 'Roe, Ben', gender: 'M', last_present: null }, { name: 'Nobody, Here', gender: 'M', last_present: null }],
  } });
  assert.equal(sync.data.matched, 2);
  assert.deepEqual(sync.data.unmatched, ['Nobody, Here']);
  // A later date already stored is never replaced by an older one.
  assert.equal(api.DB.raw.prepare("SELECT class_last_present FROM ward_members WHERE first_name = 'Ann'").get()!.class_last_present, '2026-12-06');

  const list = await api.call('GET', '/api/class-attendance/not-attending', { user: u });
  assert.equal(list.status, 200);
  assert.equal(list.data.window_from, '2026-04-01');
  assert.ok(list.data.households.some((h: { name: string }) => h.name === 'Roe, Ben'));
  assert.equal((await api.call('GET', '/api/class-attendance/not-attending', { user: wc })).status, 200);
  for (const hub of ['yc', 'cal']) {
    const other = api.addUser({ hub, church_role: hub === 'cal' ? 'Ward Bulletin Specialist' : '' });
    assert.equal((await api.call('GET', '/api/class-attendance/not-attending', { user: other })).status, 403);
  }
  assert.equal((await api.call('POST', '/api/ward-members/sync-class-attendance', { user: u, body: { rows: [] } })).status, 400);

  // A later sync whose LCR window starts later keeps the earliest start the hub has seen.
  await api.call('POST', '/api/ward-members/sync-class-attendance', { user: u, body: { window_from: '2026-07-01', rows: [{ name: 'Doe, Ann', gender: 'F', last_present: null }] } });
  assert.equal((await api.call('GET', '/api/class-attendance/not-attending', { user: u })).data.window_from, '2026-04-01');

  // A missionary out serving isn't counted as not attending.
  const ben = api.DB.raw.prepare("SELECT id FROM ward_members WHERE first_name = 'Ben'").get()!.id;
  api.DB.raw.prepare("INSERT INTO missionary_pipeline (who, status, ward_member_id, created_at, updated_at) VALUES ('Roe, Ben', 'Entered the Mission Field', ?, '', '')").run(ben);
  const after = await api.call('GET', '/api/class-attendance/not-attending', { user: u });
  assert.ok(!after.data.households.some((h: { name: string }) => h.name === 'Roe, Ben'));
});

test('attendance household notes: Bishopric and Ward Council, one record per household', async () => {
  const api = createApi();
  const u = api.addUser({ name: 'Clerk C', hub: 'both' });
  const created = await api.call('POST', '/api/attendance-household-notes', { user: u, body: { household_key: 'Doe, Ann', note: 'Visited Nov 30', ignored: 0 } });
  assert.equal(created.status, 201);
  assert.equal(created.data.created_by, 'Clerk C');
  assert.equal((await api.call('POST', '/api/attendance-household-notes', { user: u, body: { household_key: 'Doe, Ann' } })).status, 409);
  const wc = api.addUser({ name: 'WC W', hub: 'wc' });
  assert.equal((await api.call('GET', '/api/attendance-household-notes', { user: wc })).data.length, 1);
  assert.equal((await api.call('PUT', `/api/attendance-household-notes/${created.data.id}`, { user: wc, body: { ignored: 1, ignore_reason: 'Moved' } })).status, 200);
  for (const hub of ['yc', 'cal']) {
    const other = api.addUser({ hub, church_role: hub === 'cal' ? 'Ward Bulletin Specialist' : '' });
    assert.equal((await api.call('GET', '/api/attendance-household-notes', { user: other })).status, 403);
  }
});

test('LCR moves: added once to the next meeting, skipping households already typed in', async () => {
  const api = createApi();
  const u = api.addUser({ name: 'Clerk D', hub: 'both' });
  api.DB.raw.prepare("INSERT INTO bishopric_meetings (date, no_meeting) VALUES ('2099-01-04', 0), ('2099-01-11', 0)").run();
  api.DB.raw.prepare("INSERT INTO bishopric_move_items (meeting_date, kind, item, position) VALUES ('2099-01-04', 'move_in', 'Mark and Theo Lowell', 1)").run();
  const body = {
    moved_in: [
      { name: 'Lowell, Mark', age: 30, move_date: '2098-12-01', prior_unit: 'Oak Ward', position: 'Primary Household Contact', address: '300 Test Rd' },
      { name: 'Parker, Sam', age: 31, move_date: '2098-12-02', prior_unit: 'Riverside Ward', position: 'Primary Household Contact', address: '200 Sample St' },
      { name: 'Parker, Jenna Marie', age: 27, move_date: '2098-12-02', prior_unit: 'Riverside Ward', position: 'Spouse', address: '200 Sample St' },
    ],
    moved_out: [{ name: 'Grant, Peter', birth_date: '1981-11-06', move_date: '2098-12-03', new_unit: 'Lakeview Ward' }],
  };
  // The 2099 meetings are the next ones; the Lowells were already typed in, so they're skipped.
  const first = await api.call('POST', '/api/ward-members/sync-moves', { user: u, body });
  assert.equal(first.status, 200);
  assert.equal(first.data.meeting_date, '2099-01-04');
  assert.deepEqual(first.data.added, [
    'Move-in: Sam and Jenna Parker (from Riverside Ward, Dec 2)',
    'Move-out: Peter Grant (to Lakeview Ward, Dec 3)',
  ]);
  const again = await api.call('POST', '/api/ward-members/sync-moves', { user: u, body });
  assert.deepEqual(again.data.added, []);
  assert.equal(api.DB.raw.prepare("SELECT COUNT(*) AS n FROM bishopric_move_items WHERE meeting_date = '2099-01-04'").get()!.n, 3);
  assert.equal((await api.call('POST', '/api/ward-members/sync-moves', { user: u, body: { moved_in: [{ name: 'X', move_date: 'bad' }] } })).status, 400);
});

test('youth callings: the announced Sunday saves without a history entry', async () => {
  const api = createApi();
  const u = api.addUser({ name: 'Clerk E', hub: 'both' });
  const created = await api.call('POST', '/api/calling-pipeline', { user: u, body: { member: 'Doe, Sam', calling: 'Deacons Quorum President', status: '6. Sustained', type: 'Calling' } });
  assert.equal(created.status, 201);
  const upd = await api.call('PUT', `/api/calling-pipeline/${created.data.id}`, { user: u, body: { youth_announced: '2026-12-06' } });
  assert.equal(upd.status, 200);
  assert.equal(api.DB.raw.prepare('SELECT youth_announced FROM calling_pipeline WHERE id = ?').get(created.data.id)!.youth_announced, '2026-12-06');
  const history = await api.call('GET', `/api/calling-pipeline/${created.data.id}/history`, { user: u });
  assert.ok(!history.data.some((h: { field: string }) => /youth/i.test(h.field)));
});

test('bishopric rotation: typed names leave the rotation; the job follows the calling', async () => {
  const api = createApi();
  const u = api.addUser({ name: 'Clerk F', hub: 'both' });
  api.DB.raw.prepare("INSERT INTO ward_members (id, first_name, last_name, active) VALUES (1, 'Sam', 'Roe', 1), (2, 'Al', 'Poe', 1)").run();
  api.DB.raw.prepare("INSERT INTO member_callings (ward_member_id, calling, organization, synced_at) VALUES (2, 'Ward Clerk', 'Bishopric', 'x')").run();
  const m = await api.call('POST', '/api/bishopric-meetings', { user: u, body: {
    date: '2099-01-04', opening_prayer: 'Sam Roe', opening_prayer_role: 'Ward Clerk', closing_prayer: 'Sam Roe', closing_prayer_role: 'Ward Clerk',
  } });
  assert.equal(m.status, 201);
  // Typing a different closing prayer takes it out of the rotation; the opening prayer stays in.
  await api.call('PUT', `/api/bishopric-meetings/${m.data.id}`, { user: u, body: { closing_prayer: 'Someone Else' } });
  const { syncBishopricRotationNames } = await import('../functions/api/jobs');
  const result = await syncBishopricRotationNames(api.DB as unknown as D1Database, '2026-12-01');
  assert.equal(result.updated, 1);
  const row = api.DB.raw.prepare('SELECT * FROM bishopric_meetings WHERE id = ?').get(m.data.id)!;
  assert.equal(row.opening_prayer, 'Al Poe');
  assert.equal(row.closing_prayer, 'Someone Else');
  assert.equal(row.closing_prayer_role, null);
});

test('interviews: linked rows show and save the ward member recommend; unlinked rows keep their own', async () => {
  const api = createApi();
  const u = api.addUser({ name: 'Clerk G', hub: 'both' });
  api.DB.raw.prepare("INSERT INTO ward_members (id, first_name, last_name, active, birth_date, recommend_type, recommend_expires) VALUES (1, 'Ann', 'Doe', 1, '2011-03-01', 'Limited', '2027-11')").run();
  const linked = await api.call('POST', '/api/interview-pipeline', { user: u, body: { member: 'Doe, Ann', type_of_interview: 'Youth 12-15', status: 'Unassigned', ward_member_id: 1 } });
  assert.equal(linked.status, 201);
  // The interview shows the member's recommend and stores no copy of its own.
  assert.equal(linked.data.date_recommend_expires, '2027-11');
  assert.equal(api.DB.raw.prepare('SELECT date_recommend_expires FROM interview_pipeline WHERE id = ?').get(linked.data.id)!.date_recommend_expires, null);
  const list = await api.call('GET', '/api/interview-pipeline', { user: u });
  assert.equal(list.data.find((r: { id: number }) => r.id === linked.data.id).date_recommend_expires, '2027-11');
  // Editing the date on the interview saves it to the member.
  await api.call('PUT', `/api/interview-pipeline/${linked.data.id}`, { user: u, body: { date_recommend_expires: '2028-01' } });
  assert.equal(api.DB.raw.prepare('SELECT recommend_expires FROM ward_members WHERE id = 1').get()!.recommend_expires, '2028-01');
  const one = await api.call('GET', `/api/interview-pipeline/${linked.data.id}`, { user: u });
  assert.equal(one.data.date_recommend_expires, '2028-01');
  const unlinked = await api.call('POST', '/api/interview-pipeline', { user: u, body: { member: 'Roe, Ben', type_of_interview: 'Limited', status: 'Unassigned', date_recommend_expires: '2027-03' } });
  assert.equal(unlinked.data.date_recommend_expires, '2027-03');
});

test('youth interviews: in June anyone 18 or older is removed and not added back', async () => {
  const { syncYouthInterviews } = await import('../functions/api/jobs');
  const api = createApi();
  const db = api.DB as unknown as Parameters<typeof syncYouthInterviews>[0];
  const add = (first: string, birth: string) => Number(api.DB.raw.prepare(
    "INSERT INTO ward_members (first_name, last_name, active, birth_date) VALUES (?, 'Test', 1, ?)").run(first, birth).lastInsertRowid);
  add('Grad', '2009-03-10'); // 18 by June 2027
  add('Summer', '2009-07-10'); // still 17 in June 2027
  await syncYouthInterviews(db, new Date(2027, 0, 15, 12)); // both 17 in January
  const names = () => (api.DB.raw.prepare("SELECT member FROM interview_pipeline WHERE type_of_interview LIKE 'Youth%' ORDER BY member").all() as { member: string }[]).map(r => r.member);
  assert.deepEqual(names(), ['Test, Grad', 'Test, Summer']);
  await syncYouthInterviews(db, new Date(2027, 5, 2, 12));
  assert.deepEqual(names(), ['Test, Summer']);
  await syncYouthInterviews(db, new Date(2027, 6, 2, 12));
  assert.deepEqual(names(), ['Test, Summer']);
});

test('youth interviews: serving missionaries and Melchizedek Priesthood holders come off any time', async () => {
  const { syncYouthInterviews } = await import('../functions/api/jobs');
  const api = createApi();
  const db = api.DB as unknown as Parameters<typeof syncYouthInterviews>[0];
  const add = (first: string) => Number(api.DB.raw.prepare(
    "INSERT INTO ward_members (first_name, last_name, active, birth_date, priesthood_office) VALUES (?, 'Test', 1, '2009-01-10', 'Priest')").run(first).lastInsertRowid);
  const mtc = add('Mtc');
  const elder = add('Elder');
  add('Stays');
  await syncYouthInterviews(db, new Date(2026, 11, 1, 12));
  const names = () => (api.DB.raw.prepare("SELECT member FROM interview_pipeline WHERE type_of_interview LIKE 'Youth%' ORDER BY member").all() as { member: string }[]).map(r => r.member);
  assert.deepEqual(names(), ['Test, Elder', 'Test, Mtc', 'Test, Stays']);
  api.DB.raw.prepare("INSERT INTO missionary_pipeline (who, status, ward_member_id, created_at, updated_at) VALUES ('Test, Mtc', 'Entered the MTC', ?, '', '')").run(mtc);
  api.DB.raw.prepare("UPDATE ward_members SET priesthood_office = 'Elder' WHERE id = ?").run(elder);
  await syncYouthInterviews(db, new Date(2026, 11, 10, 12));
  assert.deepEqual(names(), ['Test, Stays']);
  await syncYouthInterviews(db, new Date(2026, 11, 11, 12));
  assert.deepEqual(names(), ['Test, Stays']);
});

test('music sheet sync: token required, fills blanks only', async () => {
  const api = createApi();
  const admin = api.addUser({ role: 'admin' });
  const member = api.addUser();
  assert.equal((await api.call('POST', '/api/music-sheet/token', { user: member })).status, 403);
  const { data } = await api.call('POST', '/api/music-sheet/token', { user: admin });
  assert.match(data.sync_url, /\/api\/music-sheet\/sync$/);
  const send = (token: string) => onRequestWithHeader(api, token);
  async function onRequestWithHeader(a: typeof api, token: string) {
    const { onRequest } = await import('../functions/api/[[route]]');
    const request = new Request('https://hub.test/api/music-sheet/sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sync-Token': token },
      body: JSON.stringify({ sheets: [{ name: '2099', values: [['', 'Organist/Chorister', 'Organist/Chorister', 'Opening', 'Sacrament', 'Rest/Special', 'Closing'], ['March', '', '', '', '', '', ''], ['1', 'Ann', 'Bo', '#1', '#2', '', '#3']] }] }),
    });
    const ctx = { request, env: { DB: a.DB }, params: { route: ['music-sheet', 'sync'] }, waitUntil: () => {} } as unknown as Parameters<typeof onRequest>[0];
    return onRequest(ctx);
  }
  assert.equal((await send('wrong')).status, 401);
  const res = await send(data.token);
  assert.equal(res.status, 200);
  const row = api.DB.raw.prepare("SELECT organist, chorister, opening_hymn, updated_by FROM sacrament_music WHERE meeting_date = '2099-03-01'").get() as Record<string, string>;
  assert.deepEqual({ ...row }, { organist: 'Ann', chorister: 'Bo', opening_hymn: '#1', updated_by: 'Music sheet' });
  const status = await api.call('GET', '/api/music-sheet/status', { user: admin });
  assert.equal(status.data.configured, true);
  assert.equal(status.data.status.changes.length, 1);
});

test('gluten free: the Bishopric, Ward Council and Youth Council hubs can list and mark members', async () => {
  const api = createApi();
  api.DB.raw.prepare("INSERT INTO ward_members (first_name, last_name, preferred_first_name, active, birth_date, phone) VALUES ('Ann', 'Doe', 'Annie', 1, '1990-01-01', '555'), ('Ben', 'Roe', '', 0, NULL, NULL)").run();
  const bishopric = api.addUser({ hub: 'both' });
  const wc = api.addUser({ hub: 'wc', church_role: 'Primary President' });
  const yc = api.addUser({ hub: 'yc', church_role: 'Priests Quorum Adviser' });
  const cal = api.addUser({ hub: 'cal', church_role: 'Ward Bulletin Specialist' });
  const guest = api.addUser({ role: 'guest', church_role: 'yc', hub: 'yc' });

  for (const u of [cal, guest]) assert.equal((await api.call('GET', '/api/gluten-free', { user: u })).status, 403);

  // Names only (no birthdates or phones); moved-out members aren't offered.
  const list = await api.call('GET', '/api/gluten-free', { user: wc });
  assert.deepEqual(list.data, [{ id: 1, name: 'Doe, Annie', gluten_free: false, current: true }]);

  assert.equal((await api.call('PUT', '/api/gluten-free/1', { user: yc, body: { gluten_free: true } })).status, 200);
  assert.equal((await api.call('PUT', '/api/gluten-free/2', { user: bishopric, body: { gluten_free: true } })).status, 200);
  assert.equal((await api.call('PUT', '/api/gluten-free/1', { user: wc, body: { gluten_free: 'yes' } })).status, 400);
  const after = await api.call('GET', '/api/gluten-free', { user: bishopric });
  assert.deepEqual(after.data.filter((m: { gluten_free: boolean }) => m.gluten_free).map((m: { name: string; current: boolean }) => [m.name, m.current]),
    [['Doe, Annie', true], ['Roe, Ben', false]]);
});

test('bishopric agenda items: created_at is set on add, kept on a carried-over copy, and not changed by edits', async () => {
  const api = createApi();
  const u = api.addUser({ name: 'Clerk C', church_role: 'Bishop', hub: 'both' });
  const fresh = await api.call('POST', '/api/bishopric-agenda-items', { user: u, body: { meeting_date: FUTURE, item: 'New item' } });
  assert.equal(fresh.status, 201);
  assert.ok(Math.abs(Date.parse(fresh.data.created_at) - Date.now()) < 60_000);
  const copy = await api.call('POST', '/api/bishopric-agenda-items', { user: u, body: { meeting_date: FUTURE, item: 'Old item', created_at: '2026-11-08 14:24:17' } });
  assert.equal(copy.data.created_at, '2026-11-08 14:24:17');
  const edited = await api.call('PUT', `/api/bishopric-agenda-items/${copy.data.id}`, { user: u, body: { done: 1, created_at: '2030-01-01T00:00:00Z' } });
  assert.equal(edited.data.created_at, '2026-11-08 14:24:17');
  const junk = await api.call('POST', '/api/bishopric-agenda-items', { user: u, body: { meeting_date: FUTURE, item: 'Junk', created_at: 'nope' } });
  assert.ok(!isNaN(Date.parse(junk.data.created_at)));
});
