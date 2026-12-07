// Appointments on the Bishop / Counselor calendars (schedule_entries) can be timed on
// one day, all day, or span several days (hub suggestion #45). These helpers work out
// what part of a given day an entry covers, so every overlap check — the calendar
// grid, tithing slots and interview booking — treats them the same way.
// Times are zero-padded "HH:MM" text; '24:00' stands for the end of the day.

export type ScheduleEntryKind = 'appointment' | 'unavailable';

export interface ScheduleSpanFields {
  date: string;
  start_time: string;
  end_time: string;
  all_day?: number | boolean | null;
  end_date?: string | null;
}

export const DAY_START = '00:00';
export const DAY_END = '24:00';

/** The entry's last day (YYYY-MM-DD): its end date, or its date for a one-day entry. */
export function entryLastDay(e: ScheduleSpanFields): string {
  const first = e.date.slice(0, 10);
  const end = (e.end_date || '').slice(0, 10);
  return end && end > first ? end : first;
}

export function isAllDay(e: ScheduleSpanFields): boolean {
  return !!e.all_day && e.all_day !== 0;
}

/** True for entries shown in the all-day row: all-day ones and ones that run over several days. */
export function isSpanningEntry(e: ScheduleSpanFields): boolean {
  return isAllDay(e) || entryLastDay(e) > e.date.slice(0, 10);
}

/** The part of `day` this entry covers, or null if it isn't on that day. */
export function entryWindowOn(e: ScheduleSpanFields, day: string): { start: string; end: string } | null {
  const first = e.date.slice(0, 10);
  const last = entryLastDay(e);
  if (day < first || day > last) return null;
  if (isAllDay(e)) return { start: DAY_START, end: DAY_END };
  return {
    start: day === first ? e.start_time : DAY_START,
    end: day === last ? e.end_time : DAY_END,
  };
}

/** True if the entry covers any of `start`–`end` on `day`. */
export function entryOverlaps(e: ScheduleSpanFields, day: string, start: string, end: string): boolean {
  const w = entryWindowOn(e, day.slice(0, 10));
  return !!w && w.start < end && w.end > start;
}

/** Every date (YYYY-MM-DD) from `first` to `last`, inclusive. Capped so a typo can't loop forever. */
export function datesBetween(first: string, last: string, max = 366): string[] {
  const out: string[] = [];
  const [y, m, d] = first.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  while (out.length < max) {
    const iso = dt.toISOString().slice(0, 10);
    if (iso > last.slice(0, 10)) break;
    out.push(iso);
    dt.setUTCDate(dt.getUTCDate() + 1);
  }
  return out;
}

/**
 * SQL: true when schedule entry `e` covers any of `start`–`end` on `day`.
 * All four arguments are SQL expressions (column references or `?` placeholders).
 */
export function sqlEntryOverlaps(e: string, day: string, start: string, end: string): string {
  const first = `substr(${e}.date, 1, 10)`;
  const last = `(CASE WHEN ${e}.end_date IS NOT NULL AND substr(${e}.end_date, 1, 10) > ${first} THEN substr(${e}.end_date, 1, 10) ELSE ${first} END)`;
  return `(${first} <= ${day} AND ${last} >= ${day}
    AND (CASE WHEN ${e}.all_day = 1 OR ${first} < ${day} THEN '${DAY_START}' ELSE ${e}.start_time END) < ${end}
    AND (CASE WHEN ${e}.all_day = 1 OR ${last} > ${day} THEN '${DAY_END}' ELSE ${e}.end_time END) > ${start})`;
}

/**
 * Where the entry sits on a day's time grid of 15-minute `slots`: the first slot it
 * covers and the slot index it ends before (slots.length = runs past the grid's end).
 * Null when it isn't on that day or falls outside the grid's hours.
 */
export function gridSegment(e: ScheduleSpanFields, day: string, slots: string[]): { startIdx: number; endIdx: number } | null {
  const w = entryWindowOn(e, day);
  if (!w) return null;
  const startIdx = slots.findIndex(s => s >= w.start);
  if (startIdx === -1) return null;
  let endIdx = slots.findIndex(s => s >= w.end);
  if (endIdx === -1) endIdx = slots.length;
  return endIdx > startIdx ? { startIdx, endIdx } : null;
}
