import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alreadyListed, buildMoveEntries, parseLcrDate, type MovedInRow } from '../shared/lcrMoves';

const addr = '200 Sample St\nAnytown ST 00000';
const parkers: MovedInRow[] = [
  { name: 'Parker, Baby Lee', age: 0, move_date: '2026-11-15', prior_unit: '', position: 'Household Member', address: addr },
  { name: 'Parker, Owen', age: 2, move_date: '2026-11-02', prior_unit: 'Riverside Ward', position: 'Household Member', address: addr },
  { name: 'Parker, Jenna Marie', age: 27, move_date: '2026-11-02', prior_unit: 'Riverside Ward', position: 'Spouse', address: addr },
  { name: 'Parker, Sam', age: 31, move_date: '2026-11-02', prior_unit: 'Riverside Ward', position: 'Primary Household Contact', address: addr },
];

test('parseLcrDate', () => {
  assert.equal(parseLcrDate('23 Nov 2026'), '2026-11-23');
  assert.equal(parseLcrDate('2 Feb 2021'), '2021-02-02');
  assert.equal(parseLcrDate(''), null);
});

test('move-ins: one line per household, newborns left out, preferred names used', () => {
  const [e] = buildMoveEntries(parkers, [], n => n === 'Parker, Jenna Marie' ? { last: 'Parker', first: 'Jen' } : null);
  assert.equal(e.kind, 'move_in');
  assert.equal(e.text, 'Sam, Jen and Owen Parker (from Riverside Ward, Nov 2)');
  assert.equal(e.keys.length, 3);
  const births = buildMoveEntries([{ name: 'Newborn, Baby Ann', age: 0, move_date: '2026-11-23', prior_unit: '', position: 'Household Member', address: '100 Example Ave' }], []);
  assert.equal(births.length, 0);
});

test('move-outs: grouped by date and new unit', () => {
  const entries = buildMoveEntries([], [
    { name: 'Dalton, Eli', birth_date: '2018-01-02', move_date: '2026-11-23', new_unit: 'Hillcrest Ward' },
    { name: 'Dalton, Rachel', birth_date: '1997-02-21', move_date: '2026-11-23', new_unit: 'Hillcrest Ward' },
    { name: 'Fenwick, Ivy', birth_date: '2021-02-02', move_date: '2026-11-23', new_unit: 'Hillcrest Ward' },
    { name: 'Grant, Peter', birth_date: '1981-11-06', move_date: '2026-11-01', new_unit: 'Lakeview Ward' },
  ]);
  assert.deepEqual(entries.map(e => e.text), [
    'Rachel and Eli Dalton; Ivy Fenwick (to Hillcrest Ward, Nov 23)',
    'Peter Grant (to Lakeview Ward, Nov 1)',
  ]);
});

test('alreadyListed spots a household typed in by hand', () => {
  const [e] = buildMoveEntries(parkers, []);
  assert.equal(alreadyListed(e, ['Sam, Jenna, and Owen Parker']), true);
  assert.equal(alreadyListed(e, ['Mark, Ellen and Theo Lowell']), false);
});
