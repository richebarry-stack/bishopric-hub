import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryWindowOn, entryOverlaps, gridSegment, isSpanningEntry, datesBetween } from '../shared/scheduleSpan';

const timed = { date: '2026-12-08', start_time: '10:00', end_time: '11:00' };
const allDay = { date: '2026-12-08', start_time: '09:00', end_time: '10:00', all_day: 1 };
const multi = { date: '2026-12-08', start_time: '17:00', end_time: '10:00', end_date: '2026-12-10' };

test('timed entry covers only its own window', () => {
  assert.deepEqual(entryWindowOn(timed, '2026-12-08'), { start: '10:00', end: '11:00' });
  assert.equal(entryWindowOn(timed, '2026-12-09'), null);
  assert.equal(entryOverlaps(timed, '2026-12-08', '11:00', '12:00'), false);
  assert.equal(entryOverlaps(timed, '2026-12-08', '10:30', '12:00'), true);
  assert.equal(isSpanningEntry(timed), false);
});

test('all-day entry covers the whole day and ignores its times', () => {
  assert.equal(entryOverlaps(allDay, '2026-12-08', '19:00', '19:20'), true);
  assert.equal(isSpanningEntry(allDay), true);
});

test('multi-day timed entry runs from the first day start to the last day end', () => {
  assert.deepEqual(entryWindowOn(multi, '2026-12-08'), { start: '17:00', end: '24:00' });
  assert.deepEqual(entryWindowOn(multi, '2026-12-09'), { start: '00:00', end: '24:00' });
  assert.deepEqual(entryWindowOn(multi, '2026-12-10'), { start: '00:00', end: '10:00' });
  assert.equal(entryOverlaps(multi, '2026-12-08', '09:00', '10:00'), false);
  assert.equal(entryOverlaps(multi, '2026-12-10', '10:00', '11:00'), false);
  assert.equal(isSpanningEntry(multi), true);
});

test('an end date before the start date is treated as one day', () => {
  assert.equal(entryWindowOn({ ...timed, end_date: '2026-12-01' }, '2026-12-08')?.start, '10:00');
});

test('gridSegment clips to the grid hours', () => {
  const slots = ['07:00', '07:15', '07:30', '07:45'];
  assert.deepEqual(gridSegment(allDay, '2026-12-08', slots), { startIdx: 0, endIdx: 4 });
  assert.deepEqual(gridSegment({ date: '2026-12-08', start_time: '07:15', end_time: '07:45' }, '2026-12-08', slots), { startIdx: 1, endIdx: 3 });
  assert.equal(gridSegment({ date: '2026-12-08', start_time: '20:00', end_time: '21:00' }, '2026-12-08', slots), null);
});

test('datesBetween is inclusive', () => {
  assert.deepEqual(datesBetween('2026-12-30', '2027-01-01'), ['2026-12-30', '2026-12-31', '2027-01-01']);
});
