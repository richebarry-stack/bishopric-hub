// Youth Interviews follow the Bishop / Counselor calendars: an appointment with the
// youth picked as its "With" person, or whose title names the youth, counts as that
// youth's interview. A future one fills Next interview (the youth shows Scheduled);
// once its date passes it becomes Last interview (Up to date) and Next is cleared.
// Last only ever moves forward. Group titles ("3 Sample children recommends") name no
// one person, so they're skipped, as are Unavailable entries and titles naming another
// kind of appointment (setting apart, temple trip, open house…; see isInterviewTitle).

export interface YouthNameFields {
  first_name: string;
  last_name: string;
  preferred_first_name?: string | null;
  preferred_last_name?: string | null;
}

export interface YouthInterviewRow {
  id: number;
  ward_member_id: number | null;
  last_interview_datetime: string | null;
  next_interview_date: string | null;
}

export interface CalendarEntryLite {
  date: string;
  title: string;
  kind?: string | null;
  /** The appointment's "With" person, when one was picked. */
  ward_member_id?: number | null;
}

/** Lowercase words only, so "Sample, Alex" and "Interview: Alex Sample (6 month)" compare cleanly. */
function words(s: string): string {
  return ` ${s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9']+/g, ' ').trim()} `;
}

/** Every "first last" and "last first" form of the member's legal and preferred names. */
export function nameVariants(m: YouthNameFields): string[] {
  const firsts = new Set([m.first_name, m.preferred_first_name].map(s => (s || '').trim()).filter(Boolean));
  const lasts = new Set([m.last_name, m.preferred_last_name].map(s => (s || '').trim()).filter(Boolean));
  const out = new Set<string>();
  for (const f of firsts) {
    for (const l of lasts) {
      out.add(words(`${f} ${l}`));
      out.add(words(`${l} ${f}`));
    }
  }
  return [...out].filter(v => v.trim().includes(' '));
}

/** True if the appointment title names this member (full name, either order). */
export function titleNamesMember(title: string, m: YouthNameFields): boolean {
  const t = words(title);
  return nameVariants(m).some(v => t.includes(v));
}

// Titles naming another kind of appointment (a setting apart, temple trip, open house…)
// aren't interviews, even when they name the youth or pick them as the With person.
// A title that also says interview, recommend or PPI still counts.
const INTERVIEW_WORDS = [' interview', ' interviews', ' recommend', ' recommends', ' ppi', ' ppis'];
const EVENT_WORDS = [
  ' setting apart ', ' set apart ', ' temple trip ', ' open house ', ' farewell ', ' homecoming ',
  ' baptism ', ' baptismal ', ' confirmation ', ' blessing ', ' ordination ', ' ordained ',
  ' mission call ', ' call opening ', ' wedding ', ' sealing ', ' funeral ', ' birthday ',
  ' graduation ', ' dinner ', ' party ',
];

/** False when the title names some other kind of appointment rather than an interview. */
export function isInterviewTitle(title: string): boolean {
  const t = words(title);
  if (INTERVIEW_WORDS.some(w => t.includes(`${w} `))) return true;
  return !EVENT_WORDS.some(w => t.includes(w));
}

export interface YouthInterviewUpdate {
  id: number;
  last_interview_datetime?: string;
  next_interview_date?: string;
}

/** The Youth Interviews changes the calendar calls for. `today` is YYYY-MM-DD (ward time). */
export function planYouthScheduleSync(
  rows: YouthInterviewRow[],
  members: Map<number, YouthNameFields>,
  entries: CalendarEntryLite[],
  today: string,
): YouthInterviewUpdate[] {
  const usable = entries.filter(e => e.kind !== 'unavailable' && e.date && isInterviewTitle(e.title || ''));
  const updates: YouthInterviewUpdate[] = [];
  for (const row of rows) {
    const m = row.ward_member_id ? members.get(row.ward_member_id) : undefined;
    if (!m) continue;
    // The picked "With" person, or a title that names the youth.
    const dates = usable
      .filter(e => e.ward_member_id === row.ward_member_id || (!!e.title && titleNamesMember(e.title, m)))
      .map(e => e.date.slice(0, 10)).sort();
    const pastDates = dates.filter(d => d < today);
    const futureDates = dates.filter(d => d >= today);
    const curLast = (row.last_interview_datetime || '').slice(0, 10);
    const curNext = (row.next_interview_date || '').slice(0, 10);

    const latestPast = pastDates[pastDates.length - 1];
    const last = latestPast && latestPast > curLast ? latestPast : curLast;

    let next = curNext;
    if (futureDates.length > 0) next = futureDates[0];
    // A Next date that's passed and is now covered by Last has happened: clear it.
    else if (curNext && curNext < today && last && last >= curNext) next = '';

    const u: YouthInterviewUpdate = { id: row.id };
    if (last !== curLast) u.last_interview_datetime = last;
    if (next !== curNext) u.next_interview_date = next;
    if (u.last_interview_datetime !== undefined || u.next_interview_date !== undefined) updates.push(u);
  }
  return updates;
}
