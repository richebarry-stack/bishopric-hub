import { test } from 'node:test';
import assert from 'node:assert/strict';
import { musicSheetScript, planMusicSheetSync } from '../shared/musicSheetSync';
import { parseDateBlock } from '../shared/musicPaste';

const TAB = {
  name: '2026',
  values: [
    ['', 'Organist/Chorister', 'Organist/Chorister', 'Opening ', 'Sacrament ', 'Rest/Special', 'Closing'],
    ['November', '', '', '', '', '', ''],
    ['Fast Sunday 1', 'Ann Organ', 'Bo Lead', '#1 Past Hymn', '#2', '', '#3'],
    ['December', '', '', '', '', '', ''],
    ['Fast Sunday 6', 'Ann Organ', 'Bo Lead', '#201 Joy to the World', '#170 God Our Father', '', '#204 Silent Night'],
    ['13', 'Ann Organ', 'Cy Lead', '#209 Hark', '#171 With Humble Heart', 'Choir', '#207'],
    ['20', '', '', '', '', '', ''],
  ],
};

test('two Organist/Chorister columns: organist first, chorister second', () => {
  const { patches } = parseDateBlock(TAB.values, 2026);
  assert.equal(patches['2026-12-06'].organist, 'Ann Organ');
  assert.equal(patches['2026-12-06'].chorister, 'Bo Lead');
  assert.equal(patches['2026-12-06'].opening_hymn, '#201 Joy to the World');
});

test('two Organist/Chorister columns: ", organist" and ", chorister" are dropped from the names', () => {
  const { patches } = parseDateBlock([
    ['', 'Organist/Chorister', 'Organist/Chorister', 'Opening ', 'Sacrament ', 'Rest/Special', 'Closing'],
    ['December', '', '', '', '', '', ''],
    ['13', 'Eli Robbins, organist', 'Laura Grandil, chorister', '#209', '', '', ''],
    ['20', 'Organist: Ann Organ', 'Bo Lead (Chorister)', '#1', '', '', ''],
  ], 2026);
  assert.equal(patches['2026-12-13'].organist, 'Eli Robbins');
  assert.equal(patches['2026-12-13'].chorister, 'Laura Grandil');
  assert.equal(patches['2026-12-20'].organist, 'Ann Organ');
  assert.equal(patches['2026-12-20'].chorister, 'Bo Lead');
});

test('sheet sync fills only blank fields on today-and-later Sundays', () => {
  const existing = [
    { id: 1, meeting_date: '2026-11-01', organist: null, opening_hymn: null },
    { id: 2, meeting_date: '2026-12-06', organist: 'Typed In Hub', chorister: '', opening_hymn: '#5 Hub Choice', sacrament_hymn: null, rest_special: null, closing_hymn: null },
  ];
  const plan = planMusicSheetSync([TAB, { name: 'Template', values: TAB.values }], existing, '2026-12-04');
  // Nov 1 is past: untouched. Dec 6 keeps the hub's organist and opening hymn.
  assert.deepEqual(plan.updates, [{ id: 2, date: '2026-12-06', patch: { chorister: 'Bo Lead', sacrament_hymn: '#170 God Our Father', closing_hymn: '#204 Silent Night' } }]);
  assert.deepEqual(plan.inserts.map(i => i.date), ['2026-12-13']);
  assert.equal(plan.inserts[0].patch.rest_special, 'Choir');
  assert.equal(plan.changes.length, 2);
  assert.match(plan.changes[0], /^Dec 6, 2026: Chorister Bo Lead/);
  // Nothing new the second time.
  const again = planMusicSheetSync([TAB], [
    { id: 2, meeting_date: '2026-12-06', organist: 'x', chorister: 'x', opening_hymn: 'x', sacrament_hymn: 'x', rest_special: null, closing_hymn: 'x' },
    { id: 3, meeting_date: '2026-12-13', organist: 'x', chorister: 'x', opening_hymn: 'x', sacrament_hymn: 'x', rest_special: 'x', closing_hymn: 'x' },
  ], '2026-12-04');
  assert.equal(again.changes.length, 0);
});

test('the sheet script matches year tabs and sends the token', () => {
  const script = musicSheetScript('https://hub.test/api/music-sheet/sync', 'abc123');
  assert.ok(script.includes(String.raw`/^\d{4}$/.test(`));
  assert.ok(script.includes("const TOKEN = 'abc123';"));
});
