// Activity log: what users (and the hub's syncs) changed, for the Bishopric Dashboard's
// "This Past Week" card. Only progress worth reporting is recorded — status changes on
// the records below, plus action items being checked off. New
// records aren't logged; the card is about things moving forward. The LCR sync also
// logs what changed in LCR itself (lcr-calling, lcr-ordinance, lcr-missionary, lcr-move
// rows; see lcrSync.ts), shown in its own section.
import { stripBold } from './text';
import { normCallingKey, stripCustomCalling } from './callingNames';

export interface ActivityRow {
  table_name: string;   // API table name, e.g. 'calling-pipeline'
  record_id: number;
  label: string;        // who or what, e.g. "Sample, Alex — Ward Clerk"
  detail: string;       // e.g. calling type, ordinance type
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

/**
 * The calling changes the card shows: a call accepted, a setting apart, and a release
 * extended. A release is extended when it moves to "Need to thank at pulpit", or straight
 * to Released without that step (a youth or elders quorum release, done in the quorum or class). Being
 * thanked at the pulpit afterwards, sustainings and other steps aren't listed.
 */
function shownCallingChange(from: string, to: string): boolean {
  if (['4. Called & accepted', '5. Call & accepted, handle in class/quorum', '7. Set apart', '11. Need to thank at pulpit'].includes(to)) return true;
  return to === '12. Released' && ['10. Need to release', '11.5 Release in class/quorum', '11.7 Release in elders quorum'].includes(from);
}

const RELEASE_STATUSES = new Set(['9. In release discussion', '10. Need to release', '11. Need to thank at pulpit', '11.5 Release in class/quorum', '11.7 Release in elders quorum', '12. Released']);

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
    case '5.5 With elders quorum': return `${person}${as ? ` (${calling})` : ''} is now with the elders quorum`;
    case '3.5 With stake': return `${person}${as ? ` (${calling})` : ''} is now with the stake`;
    case '14. Declined': return `${person} declined the call${as}`;
    case '11. Need to thank at pulpit': return `${person} was extended a release${as}`;
    case '11.5 Release in class/quorum': return `${person} will be released${as} in their quorum or class`;
    case '11.7 Release in elders quorum': return `${person} will be released${as} in the elders quorum`;
    case '12. Released': return from === '11. Need to thank at pulpit' ? `${person} was released${as}` : `${person} was extended a release${as}`;
    default: return `${person}${as ? ` (${calling})` : ''} moved from ${statusName(from).toLowerCase()} back to ${statusName(to).toLowerCase()}`;
  }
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
  key: string; text: string; when: string;
  /** Who made the change (the most recent one, when the same change was made more than once). */
  by: string;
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
  sustained: 'was sustained as', 'set apart': 'was set apart as', 'sustained, set apart': 'was set apart as', released: 'was released as',
};

/** LCR shows when an ordinance was recorded, not when it was performed, so say "recorded". */
function ordinanceSentence(who: string, ordinance: string): string {
  switch (ordinance) {
    case 'Baptism': return `${who}’s baptism was recorded in LCR`;
    case 'Endowment': return `${who}’s temple endowment was recorded in LCR`;
    case 'Sealing': return `${who}’s sealing to their spouse was recorded in LCR`;
    default: return `${who}’s ordination as ${/^[aeiou]/i.test(ordinance) ? 'an' : 'a'} ${ordinance.toLowerCase()} was recorded in LCR`;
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
    Callings: [], Releases: [], Ordinances: [], Babies: [], Missionaries: [], 'Action items done': [], [LCR_SECTION]: [],
  };
  const hub: HubMatch[] = [];

  for (const r of sorted) {
    if (r.table_name.startsWith('lcr-')) continue;
    const base = { when: r.changed_at, by: r.changed_by };
    // Releases the LCR sync finds with no pipeline entry have no record id; key them by name.
    const rid = r.record_id || r.label;
    if (r.table_name === 'calling-pipeline' && r.field === 'status') {
      if (!shownCallingChange(r.old_value, r.new_value)) continue;
      if (!once(`c|${rid}|${r.new_value}`)) continue;
      const isRelease = r.detail === 'Release' || RELEASE_STATUSES.has(r.new_value) || RELEASE_STATUSES.has(r.old_value);
      const line = { ...base, key: `c${rid}-${r.new_value}`, text: callingSentence(r.label, r.old_value, r.new_value) };
      sections[isRelease ? 'Releases' : 'Callings'].push(line);
      hub.push({ line, kind: 'calling', surname: surnameKey(r.label.split(' — ')[0]), calling: splitCallingLabel(r.label).calling, value: r.new_value });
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
    const base = { when: r.changed_at, by: '' };
    if (!once(`${r.table_name}|${r.record_id}|${r.label}|${r.new_value}`)) continue;
    if (r.table_name === 'lcr-calling') {
      // Only settings apart: the card leaves out sustainings and releases.
      if (!r.new_value.includes('set apart')) continue;
      const { who, calling } = splitCallingLabel(r.label);
      const statuses = LCR_CALLING_MATCH[r.new_value] || [];
      const surname = surnameKey(r.label.split(' — ')[0]);
      if (markHub(h => h.kind === 'calling' && h.surname === surname && sameCalling(h.calling, calling) && statuses.includes(h.value))) continue;
      sections[LCR_SECTION].push({
        ...base, key: `lc${r.record_id}-${calling}-${r.new_value}`,
        text: `${who} ${LCR_CALLING_TEXT[r.new_value] || 'had a calling change:'} ${stripCustomCalling(calling)}`,
      });
    } else if (r.table_name === 'lcr-ordinance') {
      const surname = surnameKey(r.label);
      if (markHub(h => h.kind === 'ordinance' && h.surname === surname && h.value === r.new_value.toLowerCase())) continue;
      sections[LCR_SECTION].push({ ...base, key: `lo${r.record_id}-${r.new_value}`, text: ordinanceSentence(personName(r.label), r.new_value) });
    } else if (r.table_name === 'lcr-missionary') {
      const surname = surnameKey(r.label);
      if (markHub(h => h.kind === 'missionary' && h.surname === surname && h.value === r.new_value)) continue;
      sections[LCR_SECTION].push({
        ...base, key: `lm${r.record_id}-${r.label}-${r.new_value}`,
        text: `${personName(r.label)} ${MISSIONARY_SENTENCES[r.new_value] || `is now ${r.new_value.toLowerCase()}`}`,
      });
    } else if (r.table_name === 'lcr-move') {
      sections[LCR_SECTION].push({ ...base, key: `lv-${r.new_value}-${r.label}`, text: moveSentence(r.label, r.new_value) });
    }
  }

  // Every section newest first. Lines were added newest first; sort again to be sure (stable, so ties keep that order).
  for (const lines of Object.values(sections)) lines.sort((a, b) => b.when.localeCompare(a.when));
  return Object.entries(sections).filter(([, lines]) => lines.length > 0).map(([title, lines]) => ({ title, lines }));
}

/** "Tue" — the weekday a change was made, for the card. */
export function weekdayLabel(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { weekday: 'short' });
}

export const WEEK_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** When the This Past Week card's week starts (set on Automation & Notifications). */
export interface WeekStartSetting { weekday: string; hour: number }
export const DEFAULT_WEEK_START: WeekStartSetting = { weekday: 'Sun', hour: 0 };

/**
 * The card's week, local time: it starts at the most recent marker (the chosen weekday and
 * hour, at or before now) and ends at the next one, a week later. The card empties at each
 * marker and fills up until the next.
 */
export function weekWindow(setting: WeekStartSetting = DEFAULT_WEEK_START, now = new Date()): { start: Date; end: Date } {
  const day = Math.max(0, WEEK_DAYS.indexOf(setting.weekday as typeof WEEK_DAYS[number]));
  let back = (now.getDay() - day + 7) % 7;
  if (new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, setting.hour) > now) back += 7;
  // Built from calendar days, not 7 × 24 hours, so a daylight-saving change keeps the hour.
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, setting.hour);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back + 7, setting.hour);
  return { start, end };
}
