export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly_nth_weekday' | 'monthly_last_weekday';

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDINAL_NAMES = ['1st', '2nd', '3rd', '4th', '5th'];

function toDate(dateStr: string): Date {
  return new Date(dateStr.slice(0, 10) + 'T12:00:00');
}

function toStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDaysStr(dateStr: string, days: number): string {
  const d = toDate(dateStr);
  d.setDate(d.getDate() + days);
  return toStr(d);
}

export function addWeeksStr(dateStr: string, weeks: number): string {
  return addDaysStr(dateStr, weeks * 7);
}

export function getNthWeekdayInfo(dateStr: string): { weekday: number; nth: number } {
  const d = toDate(dateStr);
  return { weekday: d.getDay(), nth: Math.floor((d.getDate() - 1) / 7) + 1 };
}

export function nthWeekdayOfMonth(year: number, month: number, weekday: number, nth: number): string | null {
  const firstWeekday = new Date(year, month, 1, 12).getDay();
  const day = 1 + ((weekday - firstWeekday + 7) % 7) + (nth - 1) * 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  if (day > daysInMonth) return null;
  return toStr(new Date(year, month, day, 12));
}

/** Last occurrence of `weekday` in the month (YYYY-MM-DD). */
export function lastWeekdayOfMonth(year: number, month: number, weekday: number): string {
  const last = new Date(year, month + 1, 0, 12);
  last.setDate(last.getDate() - ((last.getDay() - weekday + 7) % 7));
  return toStr(last);
}

/** True when the date falls in the last 7 days of its month (so it's the "last" weekday). */
export function isLastWeekdayOfMonth(dateStr: string): boolean {
  const d = toDate(dateStr);
  return d.getDate() + 7 > new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

/** First date on or after `fromDate` that is the nth (1–4, or 'last') `weekday` of its month. */
export function firstMonthlyOnOrAfter(fromDate: string, weekday: number, nth: number | 'last'): string {
  const from = toDate(fromDate);
  let year = from.getFullYear();
  let month = from.getMonth();
  for (let i = 0; i < 3; i++) {
    const d = nth === 'last' ? lastWeekdayOfMonth(year, month, weekday) : nthWeekdayOfMonth(year, month, weekday, nth);
    if (d && d >= fromDate.slice(0, 10)) return d;
    month += 1;
    if (month > 11) { month = 0; year += 1; }
  }
  return fromDate.slice(0, 10);
}

export function describeRecurrence(
  frequency: RecurrenceFrequency,
  interval: number,
  endDate: string,
  startDate: string,
): string {
  const endLabel = toDate(endDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  if (frequency === 'daily') return `Every ${interval} day${interval === 1 ? '' : 's'} until ${endLabel}`;
  if (frequency === 'weekly') return `Every ${interval} week${interval === 1 ? '' : 's'} until ${endLabel}`;
  const { weekday, nth } = getNthWeekdayInfo(startDate);
  const ordinal = frequency === 'monthly_last_weekday' ? 'last' : ORDINAL_NAMES[nth - 1] || `${nth}th`;
  const every = interval === 1 ? 'month' : `${interval} months`;
  return `Every ${every} on the ${ordinal} ${WEEKDAY_NAMES[weekday]} until ${endLabel}`;
}

// Generates occurrence dates strictly after startDate, up to and including endDate,
// capped at maxOccurrences. For monthly_nth_weekday, months where the nth weekday
// doesn't exist (e.g. a 5th Friday) are skipped rather than substituted.
export function generateRecurrenceDates(
  startDate: string,
  endDate: string,
  frequency: RecurrenceFrequency,
  interval: number,
  maxOccurrences: number,
): string[] {
  const dates: string[] = [];

  if (frequency === 'monthly_nth_weekday' || frequency === 'monthly_last_weekday') {
    const { weekday, nth } = getNthWeekdayInfo(startDate);
    const last = frequency === 'monthly_last_weekday';
    const start = toDate(startDate);
    let year = start.getFullYear();
    let month = start.getMonth();
    const yearLimit = year + 50;
    while (dates.length < maxOccurrences && year <= yearLimit) {
      month += interval;
      year += Math.floor(month / 12);
      month = ((month % 12) + 12) % 12;
      const next = last ? lastWeekdayOfMonth(year, month, weekday) : nthWeekdayOfMonth(year, month, weekday, nth);
      if (next) {
        if (next > endDate) break;
        dates.push(next);
      }
    }
    return dates;
  }

  let current = startDate;
  while (dates.length < maxOccurrences) {
    current = frequency === 'daily' ? addDaysStr(current, interval) : addWeeksStr(current, interval);
    if (current > endDate) break;
    dates.push(current);
  }
  return dates;
}
