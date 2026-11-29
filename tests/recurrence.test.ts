import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateRecurrenceDates, firstMonthlyOnOrAfter, isLastWeekdayOfMonth, lastWeekdayOfMonth, describeRecurrence } from '../src/lib/recurrence';

test('last weekday of the month', () => {
  assert.equal(lastWeekdayOfMonth(2026, 10, 0), '2026-11-29'); // last Sunday of Nov 2026
  assert.equal(lastWeekdayOfMonth(2027, 1, 0), '2027-02-28');
  assert.equal(isLastWeekdayOfMonth('2026-11-29'), true);
  assert.equal(isLastWeekdayOfMonth('2026-11-22'), false);
  assert.deepEqual(
    generateRecurrenceDates('2026-11-29', '2027-03-31', 'monthly_last_weekday', 1, 50),
    ['2026-12-27', '2027-01-31', '2027-02-28', '2027-03-28'],
  );
  assert.equal(describeRecurrence('monthly_last_weekday', 1, '2027-03-31', '2026-11-29'), 'Every month on the last Sunday until Mar 31, 2027');
});

test('first matching monthly date on or after a date', () => {
  assert.equal(firstMonthlyOnOrAfter('2026-11-29', 0, 1), '2026-12-06'); // 1st Sunday after Nov 29
  assert.equal(firstMonthlyOnOrAfter('2026-12-06', 0, 1), '2026-12-06');
  assert.equal(firstMonthlyOnOrAfter('2026-12-01', 2, 'last'), '2026-12-29'); // last Tuesday of Dec
  assert.deepEqual(
    generateRecurrenceDates('2026-12-06', '2027-03-01', 'monthly_nth_weekday', 1, 50),
    ['2027-01-03', '2027-02-07'],
  );
});

test('every other week', () => {
  assert.deepEqual(generateRecurrenceDates('2026-12-01', '2026-12-31', 'weekly', 2, 50), ['2026-12-15', '2026-12-29']);
});
