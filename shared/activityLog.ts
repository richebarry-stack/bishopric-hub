// Activity log: what users (and the hub's syncs) changed, for the Bishopric Dashboard's
// "This Past Week" card. Only progress worth reporting is recorded — status changes on
// the records below, plus interview dates and action items being checked off. New
// records aren't logged; the card is about things moving forward. The LCR sync also
// logs what changed in LCR itself (lcr-calling, lcr-ordinance, lcr-missionary, lcr-move
// rows; see lcrSync.ts), shown in its own section.
import { stripBold } from './text';
import { normCallingKey, stripCustomCalling } from './callingNames';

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

export interface WeeklyLine {
  key: string; text: string; when: string; by: string; rank: number;
  /** Also showed up in LCR this week, so it was updated in both places. */
  inLcr?: boolean;
}
export interface WeeklyGroup { title: string; lines: WeeklyLine[] }

/** Title of the section listing changes the LCR sync found. */
export const LCR_SECTION = 'Updated in LCR';

/** Lowercase surname, for matching a hub record to an LCR change ("Sample, Alex" or "Alex Sample"). */
function surnameKey(raw: string): string {
  const s = stripBold(raw).trim();
  const last = s.includes(',') ? s.split(',')[0] : s.split(/\s+/).pop() || '';
  return last.toLowerCase().replace(/[^a-z]/g, '');
}
/** Two calling names are the same if one contains the other ("Primary Teacher" / "Primary Teacher CTR 5"). */
function sameCalling(a: string, b: string): boolean {
  const x = normCallingKey(a), y = normCallingKey(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
}

/** Hub calling statuses each LCR calling change lines up with. */
const LCR_CALLING_MATCH: Record<string, string[]> = {
  sustained: ['6. Sustained'],
  'set apart': ['7. Set apart'],
  'sustained, set apart': ['6. Sustained', '7. Set apart'],
  released: ['11. Need to thank at pulpit', '12. Released'],
};
const LCR_CALLING_TEXT: Record<string, string> = {
  sustained: 'was sustained as', 'set apart': 'was set apart as', 'sustained, set apart': 'was sustained and set apart as', released: 'was released as',
};
const LCR_CALLING_RANK: Record<string, number> = { 'sustained, set apart': 0, 'set apart': 1, sustained: 2, released: 3 };

function ordinanceSentence(who: string, ordinance: string): string {
  switch (ordinance) {
    case 'Baptism': return `${who} was baptized`;
    case 'Endowment': return `${who} received the temple endowment`;
    case 'Sealing': return `${who} was sealed to their spouse`;
    default: return `${who} was ordained ${/^[aeiou]/i.test(ordinance) ? 'an' : 'a'} ${ordinance.toLowerCase()}`;
  }
}

/** "Sam and Jo Parker (from Riverside Ward, Nov 2)" → "Sam and Jo Parker moved in (from Riverside Ward, Nov 2)". */
function moveSentence(text: string, kind: string): string {
  const verb = kind === 'move_in' ? 'moved in' : 'moved out';
  const i = text.indexOf(' (');
  return i === -1 ? `${text} ${verb}` : `${text.slice(0, i)} ${verb}${text.slice(i)}`;
}

interface HubMatch { line: WeeklyLine; kind: string; surname: string; calling: string; value: string }

/**
 * Groups the week's activity into the dashboard card's sections as plain sentences, one per change.
 * Changes the LCR sync found (lcr-* rows) get their own section, except ones the hub already
 * lists — those hub lines are marked as updated in LCR too instead.
 */
export function summarizeWeek(rows: ActivityRow[]): WeeklyGroup[] {
  const sorted = [...rows].sort((a, b) => b.changed_at.localeCompare(a.changed_at));
  const seen = new Set<string>();
  const once = (key: string) => (seen.has(key) ? false : (seen.add(key), true));
  const sections: Record<string, WeeklyLine[]> = {
    Callings: [], Releases: [], Interviews: [], Ordinances: [], Babies: [], Missionaries: [], 'Action items done': [], [LCR_SECTION]: [],
  };
  const hub: HubMatch[] = [];

  for (const r of sorted) {
    if (r.table_name.startsWith('lcr-')) continue;
    const base = { when: r.changed_at, by: r.changed_by, rank: 0 };
    // Releases the LCR sync finds with no pipeline entry have no record id; key them by name.
    const rid = r.record_id || r.label;
    if (r.table_name === 'calling-pipeline' && r.field === 'status') {
      if (CALLING_COMPLETE.has(r.new_value)) continue;
      if (!CALLING_PROGRESS.has(r.new_value) && !CALLING_ACTION.has(r.old_value)) continue;
      if (!once(`c|${rid}|${r.new_value}`)) continue;
      const isRelease = r.detail === 'Release' || RELEASE_STATUSES.has(r.new_value) || RELEASE_STATUSES.has(r.old_value);
      const rank = CALLING_GROUP_ORDER.indexOf(r.new_value);
      const line = { ...base, rank: rank === -1 ? 99 : rank, key: `c${rid}-${r.new_value}`, text: callingSentence(r.label, r.old_value, r.new_value) };
      sections[isRelease ? 'Releases' : 'Callings'].push(line);
      hub.push({ line, kind: 'calling', surname: surnameKey(r.label.split(' — ')[0]), calling: splitCallingLabel(r.label).calling, value: r.new_value });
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
        const line = { ...base, key: `o${r.record_id}-${r.new_value}`, text };
        sections.Ordinances.push(line);
        hub.push({ line, kind: 'ordinance', surname: surnameKey(r.label), calling: '', value: r.detail.toLowerCase() });
      }
    } else if (r.table_name === 'babies' && r.field === 'status') {
      if (once(`b|${r.record_id}|${r.new_value}`)) {
        const name = personName(r.label) || 'A baby';
        sections.Babies.push({ ...base, key: `b${r.record_id}-${r.new_value}`, text: `${name} ${BABY_SENTENCES[r.new_value] || `is now ${r.new_value.toLowerCase()}`}` });
      }
    } else if (r.table_name === 'missionary-pipeline' && r.field === 'status') {
      if (once(`m|${r.record_id}|${r.new_value}`)) {
        const status = r.new_value.replace(/^\d+-/, '');
        const line = { ...base, key: `m${r.record_id}-${r.new_value}`, text: `${personName(r.label)} ${MISSIONARY_SENTENCES[status] || `is now ${status.toLowerCase()}`}` };
        sections.Missionaries.push(line);
        hub.push({ line, kind: 'missionary', surname: surnameKey(r.label), calling: '', value: status });
      }
    } else if (r.table_name === 'tasks' && r.field === 'done') {
      if (Number(r.new_value) === 1 && once(`t|${r.record_id}`)) {
        sections['Action items done'].push({ ...base, key: `t${r.record_id}`, text: r.detail ? `${r.label} (${r.detail})` : r.label });
      }
    }
  }

  // LCR changes: a hub line for the same person and change is marked instead of repeated.
  const markHub = (match: (h: HubMatch) => boolean) => {
    const hits = hub.filter(match);
    for (const h of hits) h.line.inLcr = true;
    return hits.length > 0;
  };
  for (const r of sorted) {
    if (!r.table_name.startsWith('lcr-')) continue;
    const base = { when: r.changed_at, by: '', rank: 0 };
    if (!once(`${r.table_name}|${r.record_id}|${r.label}|${r.new_value}`)) continue;
    if (r.table_name === 'lcr-calling') {
      const { who, calling } = splitCallingLabel(r.label);
      const statuses = LCR_CALLING_MATCH[r.new_value] || [];
      const surname = surnameKey(r.label.split(' — ')[0]);
      if (markHub(h => h.kind === 'calling' && h.surname === surname && sameCalling(h.calling, calling) && statuses.includes(h.value))) continue;
      sections[LCR_SECTION].push({
        ...base, rank: LCR_CALLING_RANK[r.new_value] ?? 3, key: `lc${r.record_id}-${calling}-${r.new_value}`,
        text: `${who} ${LCR_CALLING_TEXT[r.new_value] || 'had a calling change:'} ${stripCustomCalling(calling)}`,
      });
    } else if (r.table_name === 'lcr-ordinance') {
      const surname = surnameKey(r.label);
      if (markHub(h => h.kind === 'ordinance' && h.surname === surname && h.value === r.new_value.toLowerCase())) continue;
      sections[LCR_SECTION].push({ ...base, rank: 10, key: `lo${r.record_id}-${r.new_value}`, text: ordinanceSentence(personName(r.label), r.new_value) });
    } else if (r.table_name === 'lcr-missionary') {
      const surname = surnameKey(r.label);
      if (markHub(h => h.kind === 'missionary' && h.surname === surname && h.value === r.new_value)) continue;
      sections[LCR_SECTION].push({
        ...base, rank: 20, key: `lm${r.record_id}-${r.label}-${r.new_value}`,
        text: `${personName(r.label)} ${MISSIONARY_SENTENCES[r.new_value] || `is now ${r.new_value.toLowerCase()}`}`,
      });
    } else if (r.table_name === 'lcr-move') {
      sections[LCR_SECTION].push({ ...base, rank: r.new_value === 'move_in' ? 30 : 31, key: `lv-${r.new_value}-${r.label}`, text: moveSentence(r.label, r.new_value) });
    }
  }

  for (const k of ['Callings', 'Releases', LCR_SECTION]) sections[k].sort((a, b) => a.rank - b.rank || b.when.localeCompare(a.when));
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
