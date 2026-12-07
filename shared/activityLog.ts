// Activity log: what users (and the hub's syncs) changed, for the Bishopric Dashboard's
// "This Past Week" card. Only progress worth reporting is recorded — status changes on
// the records below, plus interview dates and action items being checked off. New
// records aren't logged; the card is about things moving forward.
import { stripBold } from './text';

export interface ActivityRow {
  table_name: string;   // API table name, e.g. 'calling-pipeline'
  record_id: number;
  label: string;        // who or what, e.g. "Sample, Alex — Ward Clerk"
  detail: string;       // e.g. calling type, interview type
  field: string;
  old_value: string;
  new_value: string;
  changed_at: string;   // ISO time
  changed_by: string;
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

interface TrackedTable {
  fields: string[];
  label: (r: Row) => string;
  detail: (r: Row) => string;
}

export const TRACKED_TABLES: Record<string, TrackedTable> = {
  'calling-pipeline': {
    fields: ['status'],
    label: r => [stripBold(str(r.member)).trim(), str(r.calling).trim()].filter(Boolean).join(' — '),
    detail: r => str(r.type) || 'Calling',
  },
  'interview-pipeline': {
    fields: ['status', 'last_interview_datetime'],
    label: r => stripBold(str(r.member)).trim(),
    detail: r => str(r.type_of_interview),
  },
  ordinances: { fields: ['status'], label: r => str(r.member_name).trim(), detail: r => str(r.ordinance_type) },
  babies: { fields: ['status'], label: r => str(r.name).trim(), detail: () => '' },
  'missionary-pipeline': { fields: ['status'], label: r => str(r.who).trim(), detail: () => '' },
  tasks: { fields: ['done'], label: r => str(r.task).trim(), detail: r => str(r.assigned_to).trim() },
};

/** Log rows for an update to a tracked table: one per tracked field whose value changed. */
export function activityRowsForUpdate(
  tableName: string, recordId: number, before: Row | null, changes: Row, changedBy: string, now: string,
): ActivityRow[] {
  const spec = TRACKED_TABLES[tableName];
  if (!spec || !before) return [];
  const after = { ...before, ...changes };
  const out: ActivityRow[] = [];
  for (const field of spec.fields) {
    if (!(field in changes)) continue;
    const oldValue = str(before[field]);
    const newValue = str(after[field]);
    if (oldValue === newValue || (field === 'done' && Number(oldValue || 0) === Number(newValue || 0))) continue;
    out.push({
      table_name: tableName, record_id: recordId, label: spec.label(after), detail: spec.detail(after),
      field, old_value: oldValue, new_value: newValue, changed_at: now, changed_by: changedBy,
    });
  }
  return out;
}

// ── Summarizing for the dashboard ────────────────────────────────────────────

/** Calling statuses that mean real progress (called, sustained, set apart, released…). */
const CALLING_PROGRESS = new Set([
  '4. Called & accepted', '5. Call & accepted, handle in class/quorum', '6. Sustained', '7. Set apart',
  '3.5 With stake', '11. Need to thank at pulpit', '12. Released', '14. Declined',
]);
/** Leaving these counts as progress whatever the next status is. */
const CALLING_ACTION = new Set(['3. Approved and assigned', '3.5 With stake', '10. Need to release']);
/** Bookkeeping, not news: the entry just became Complete. */
const CALLING_COMPLETE = new Set(['8. Calling complete', '13. Release complete']);

/** Order within Callings / Releases: furthest along first. */
const CALLING_GROUP_ORDER = [
  '7. Set apart', '6. Sustained', '5. Call & accepted, handle in class/quorum', '4. Called & accepted', '3.5 With stake', '14. Declined',
  '12. Released', '11. Need to thank at pulpit',
];
const RELEASE_STATUSES = new Set(['9. In release discussion', '10. Need to release', '11. Need to thank at pulpit', '12. Released']);

const INTERVIEW_DONE = new Set(['Interviewed', 'Delivered/Complete', 'Complete']);
const ORDINANCE_DONE = new Set(['Completed', 'Recorded']);

/** "6. Sustained" → "Sustained". */
export const statusName = (s: string) => s.replace(/^\d+(\.\d+)?\.?\s*/, '');

/** "Sample, Alex" → "Alex Sample"; anything else is left as typed. */
export function personName(raw: string): string {
  const s = raw.trim();
  const parts = s.split(',');
  return parts.length === 2 && parts[1].trim() ? `${parts[1].trim()} ${parts[0].trim()}` : s;
}

/** A calling log label is "Member — Calling"; either side may be blank. */
function splitCallingLabel(label: string): { who: string; calling: string } {
  const i = label.indexOf(' — ');
  return i === -1 ? { who: personName(label), calling: '' } : { who: personName(label.slice(0, i)), calling: label.slice(i + 3).trim() };
}

/** One plain sentence for a calling status change, e.g. "Alex Sample was set apart as Ward Clerk". */
function callingSentence(label: string, from: string, to: string): string {
  const { who, calling } = splitCallingLabel(label);
  const person = who || (calling ? `The ${calling} calling` : 'A calling');
  const as = calling && who ? ` as ${calling}` : '';
  switch (to) {
    case '4. Called & accepted':
    case '5. Call & accepted, handle in class/quorum': return `${person} accepted the call${as}`;
    case '6. Sustained': return `${person} was sustained${as}`;
    case '7. Set apart': return `${person} was set apart${as}`;
    case '3.5 With stake': return `${person}${as ? ` (${calling})` : ''} is now with the stake`;
    case '14. Declined': return `${person} declined the call${as}`;
    case '11. Need to thank at pulpit': return `${person} was released${as} and will be thanked at the pulpit`;
    case '12. Released': return `${person} was released${as}`;
    default: return `${person}${as ? ` (${calling})` : ''} moved from ${statusName(from).toLowerCase()} back to ${statusName(to).toLowerCase()}`;
  }
}

function interviewName(type: string): string {
  if (/youth/i.test(type)) return 'youth interview';
  if (/temple|limited/i.test(type)) return 'temple recommend interview';
  if (/setting apart/i.test(type)) return 'setting apart';
  if (!type) return 'interview';
  return /interview/i.test(type) ? type.toLowerCase() : `${type.toLowerCase()} interview`;
}

const BABY_SENTENCES: Record<string, string> = { Born: 'was born', Blessed: 'was blessed', Recorded: 'has a church record now' };
const MISSIONARY_SENTENCES: Record<string, string> = {
  'Candidate Completing Forms': 'started mission papers',
  "Ready for Bishop's Action": 'has mission papers ready for the bishop',
  'With the Stake President': 'has mission papers with the stake president',
  'With Church Headquarters': 'has mission papers at Church headquarters',
  'Assignment Made': 'received a mission call',
  'Entered the MTC': 'entered the MTC',
  'Entered the Mission Field': 'entered the mission field',
  'Released from Mission Field': 'returned home from a mission',
  'Postponed Mission Start Date': 'postponed their mission start date',
  'On Leave': 'is on leave from their mission',
  Canceled: 'is no longer planning to serve right now',
};

export interface WeeklyLine { key: string; text: string; when: string; by: string; rank: number }
export interface WeeklyGroup { title: string; lines: WeeklyLine[] }

/** Groups the week's activity into the dashboard card's sections as plain sentences, one per change. */
export function summarizeWeek(rows: ActivityRow[]): WeeklyGroup[] {
  const sorted = [...rows].sort((a, b) => b.changed_at.localeCompare(a.changed_at));
  const seen = new Set<string>();
  const once = (key: string) => (seen.has(key) ? false : (seen.add(key), true));
  const sections: Record<string, WeeklyLine[]> = {
    Callings: [], Releases: [], Interviews: [], Ordinances: [], Babies: [], Missionaries: [], 'Action items done': [],
  };

  for (const r of sorted) {
    const base = { when: r.changed_at, by: r.changed_by, rank: 0 };
    // Releases the LCR sync finds with no pipeline entry have no record id; key them by name.
    const rid = r.record_id || r.label;
    if (r.table_name === 'calling-pipeline' && r.field === 'status') {
      if (CALLING_COMPLETE.has(r.new_value)) continue;
      if (!CALLING_PROGRESS.has(r.new_value) && !CALLING_ACTION.has(r.old_value)) continue;
      if (!once(`c|${rid}|${r.new_value}`)) continue;
      const isRelease = r.detail === 'Release' || RELEASE_STATUSES.has(r.new_value) || RELEASE_STATUSES.has(r.old_value);
      const rank = CALLING_GROUP_ORDER.indexOf(r.new_value);
      sections[isRelease ? 'Releases' : 'Callings'].push({
        ...base, rank: rank === -1 ? 99 : rank, key: `c${rid}-${r.new_value}`, text: callingSentence(r.label, r.old_value, r.new_value),
      });
    } else if (r.table_name === 'interview-pipeline') {
      const done = r.field === 'status' ? INTERVIEW_DONE.has(r.new_value) && !INTERVIEW_DONE.has(r.old_value)
        : r.field === 'last_interview_datetime' && !!r.new_value && r.new_value.slice(0, 10) > r.old_value.slice(0, 10);
      if (done && once(`i|${r.record_id}`)) {
        sections.Interviews.push({ ...base, key: `i${r.record_id}`, text: `${personName(r.label)} had a ${interviewName(r.detail)}` });
      }
    } else if (r.table_name === 'ordinances' && r.field === 'status') {
      if (ORDINANCE_DONE.has(r.new_value) && once(`o|${r.record_id}|${r.new_value}`)) {
        const what = r.detail ? r.detail.toLowerCase() : 'ordinance';
        const text = r.new_value === 'Recorded'
          ? `${personName(r.label)}’s ${what} was recorded`
          : `${personName(r.label)} received the ${what}`;
        sections.Ordinances.push({ ...base, key: `o${r.record_id}-${r.new_value}`, text });
      }
    } else if (r.table_name === 'babies' && r.field === 'status') {
      if (once(`b|${r.record_id}|${r.new_value}`)) {
        const name = personName(r.label) || 'A baby';
        sections.Babies.push({ ...base, key: `b${r.record_id}-${r.new_value}`, text: `${name} ${BABY_SENTENCES[r.new_value] || `is now ${r.new_value.toLowerCase()}`}` });
      }
    } else if (r.table_name === 'missionary-pipeline' && r.field === 'status') {
      if (once(`m|${r.record_id}|${r.new_value}`)) {
        const status = r.new_value.replace(/^\d+-/, '');
        sections.Missionaries.push({ ...base, key: `m${r.record_id}-${r.new_value}`, text: `${personName(r.label)} ${MISSIONARY_SENTENCES[status] || `is now ${status.toLowerCase()}`}` });
      }
    } else if (r.table_name === 'tasks' && r.field === 'done') {
      if (Number(r.new_value) === 1 && once(`t|${r.record_id}`)) {
        sections['Action items done'].push({ ...base, key: `t${r.record_id}`, text: r.detail ? `${r.label} (${r.detail})` : r.label });
      }
    }
  }

  for (const k of ['Callings', 'Releases']) sections[k].sort((a, b) => a.rank - b.rank || b.when.localeCompare(a.when));
  return Object.entries(sections).filter(([, lines]) => lines.length > 0).map(([title, lines]) => ({ title, lines }));
}

/** "Tue" — the weekday a change was made, for the card. */
export function weekdayLabel(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { weekday: 'short' });
}

/** Start of the most recent Sunday before today (today's Sunday counts as this week, so on a Sunday it's a week ago), local time. */
export function sinceLastSunday(now = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - (d.getDay() === 0 ? 7 : d.getDay()));
  return d;
}
