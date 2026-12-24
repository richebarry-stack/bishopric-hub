// LCR review suggests Calling Pipeline statuses; nothing moves until it's accepted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from './helpers/apiHarness';
import { LCR_RELEASED } from '../shared/lcrSuggestion';

function setup() {
  const api = createApi();
  const admin = api.addUser({ name: 'Casey Tester', role: 'admin', hub: 'both' });
  const m = api.DB.raw.prepare("INSERT INTO ward_members (first_name, last_name, active) VALUES ('Dana', 'Sample', 1)").run();
  const memberId = Number(m.lastInsertRowid);
  const add = (calling: string, status: string, type = 'Calling') => Number(api.DB.raw.prepare(
    "INSERT INTO calling_pipeline (member, calling, organization, status, type, assigned_to, ward_member_id, created_at, updated_at) VALUES ('Sample, Dana', ?, 'Primary', ?, ?, '', ?, datetime('now'), datetime('now'))"
  ).run(calling, status, type, memberId).lastInsertRowid);
  const get = (id: number) => api.DB.raw.prepare('SELECT * FROM calling_pipeline WHERE id = ?').get(id) as Record<string, unknown>;
  const sync = (rows: { calling: string; set_apart: boolean }[]) => api.call('POST', '/api/ward-members/sync-callings', {
    user: admin, body: { rows: rows.map(r => ({ organization: 'Primary', person: 'Sample, Dana', sustained_date: null, ...r })) },
  });
  return { api, admin, add, get, sync };
}

test('LCR sustained/set apart is suggested, not applied; checkmarks still record', async () => {
  const { add, get, sync, api, admin } = setup();
  const id = add('Primary Teacher', '4. Called & accepted');
  const res = await sync([{ calling: 'Primary Teacher', set_apart: true }]);
  assert.equal(res.status, 200);
  let row = get(id);
  assert.equal(row.status, '4. Called & accepted');
  assert.equal(row.lcr_suggested_status, '7. Set apart');
  assert.equal(row.sustain_recorded, 1);
  assert.equal(row.set_apart_recorded, 1);
  assert.match(res.data.changed[0].action, /waiting for Accept/);

  // A second review doesn't report it again.
  assert.equal((await sync([{ calling: 'Primary Teacher', set_apart: true }])).data.changed.length, 0);

  // Accepting finishes it, since LCR has it all recorded.
  await api.call('PUT', `/api/calling-pipeline/${id}`, { user: admin, body: { status: '7. Set apart', lcr_suggested_status: null } });
  row = get(id);
  assert.equal(row.status, '8. Calling complete');
});

test('a dismissed suggestion is not offered again, but a newer one is', async () => {
  const { add, get, sync, api, admin } = setup();
  const id = add('Primary Teacher', '4. Called & accepted');
  await sync([{ calling: 'Primary Teacher', set_apart: false }]);
  assert.equal(get(id).lcr_suggested_status, '6. Sustained');
  await api.call('PUT', `/api/calling-pipeline/${id}`, { user: admin, body: { lcr_suggested_status: null, lcr_dismissed_status: '6. Sustained' } });
  await sync([{ calling: 'Primary Teacher', set_apart: false }]);
  assert.equal(get(id).lcr_suggested_status, null);
  await sync([{ calling: 'Primary Teacher', set_apart: true }]);
  assert.equal(get(id).lcr_suggested_status, '7. Set apart');
  assert.equal(get(id).status, '4. Called & accepted');
});

test('a release LCR shows is suggested on the tracked release, or on the calling when none is tracked', async () => {
  const { add, get, sync, api } = setup();
  const kept = add('Primary Teacher', '8. Calling complete');
  const gone = add('Nursery Leader', '8. Calling complete');
  const rel = add('Nursery Leader', '10. Need to release', 'Release');
  api.DB.raw.prepare('UPDATE calling_pipeline SET lcr_calling_confirmed = 1 WHERE id IN (?, ?)').run(kept, gone);
  const other = add('Activity Days Leader', '8. Calling complete');
  api.DB.raw.prepare('UPDATE calling_pipeline SET lcr_calling_confirmed = 1 WHERE id = ?').run(other);

  const before = (api.DB.raw.prepare('SELECT COUNT(*) AS n FROM calling_pipeline').get() as { n: number }).n;
  await sync([{ calling: 'Primary Teacher', set_apart: true }]);
  assert.equal(get(rel).status, '10. Need to release');
  assert.equal(get(rel).lcr_suggested_status, '12. Released');
  assert.equal(get(rel).release_recorded, 1);
  assert.equal(get(other).lcr_suggested_status, LCR_RELEASED);
  assert.equal((api.DB.raw.prepare('SELECT COUNT(*) AS n FROM calling_pipeline').get() as { n: number }).n, before, 'no entries created');
});
