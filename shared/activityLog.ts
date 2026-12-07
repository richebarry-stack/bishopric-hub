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

/** Card order: callings furthest along first, then releases, then anything else. */
const CALLING_GROUP_ORDER = [
  '7. Set apart', '6. Sustained', '5. Call & accepted, handle in class/quorum', '4. Called & accepted', '3.5 With stake', '14. Declined',
  '12. Released', '11. Need to thank at pulpit',
];

const INTERVIEW_DONE = new Set(['Interviewed', 'Delivered/Complete', 'Complete']);
const ORDINANCE_DONE = new Set(['Completed', 'Recorded']);

/** "6. Sustained" → "Sustained". */
export const statusName = (s: string) => s.replace(/^\d+(\.\d+)?\.?\s*/, '');

export interface WeeklyLine { key: string; text: string; detail?: string; when: string; by: string }
export interface WeeklyGroup { title: string; lines: WeeklyLine[] }

/** Groups the week's activity into the dashboard card's sections, newest first, one line per change. */
export function summarizeWeek(rows: ActivityRow[]): WeeklyGroup[] {
  const sorted = [...rows].sort((a, b) => b.changed_at.localeCompare(a.changed_at));
  const seen = new Set<string>();
  const once = (key: string) => (seen.has(key) ? false : (seen.add(key), true));

  // Callings: one sub-group per status reached (Set apart, Sustained, Released…).
  const callingsByStatus = new Map<string, WeeklyLine[]>();
  const interviews: WeeklyLine[] = [];
  const ordinances: WeeklyLine[] = [];
  const babies: WeeklyLine[] = [];
  const missionaries: WeeklyLine[] = [];
  const tasks: WeeklyLine[] = [];

  for (const r of sorted) {
    const base = { when: r.changed_at, by: r.changed_by };
    // Releases the LCR sync finds with no pipeline entry have no record id; key them by name.
    const rid = r.record_id || r.label;
    if (r.table_name === 'calling-pipeline' && r.field === 'status') {
      if (CALLING_COMPLETE.has(r.new_value)) continue;
      if (!CALLING_PROGRESS.has(r.new_value) && !CALLING_ACTION.has(r.old_value)) continue;
      if (!once(`c|${rid}|${r.new_value}`)) continue;
      const list = callingsByStatus.get(r.new_value) || [];
      list.push({ ...base, key: `c${rid}-${r.new_value}`, text: r.label, detail: r.old_value ? `from ${statusName(r.old_value)}` : undefined });
      callingsByStatus.set(r.new_value, list);
    } else if (r.table_name === 'interview-pipeline') {
      const done = r.field === 'status' ? INTERVIEW_DONE.has(r.new_value) && !INTERVIEW_DONE.has(r.old_value)
        : r.field === 'last_interview_datetime' && !!r.new_value && r.new_value.slice(0, 10) > r.old_value.slice(0, 10);
      if (done && once(`i|${r.record_id}`)) interviews.push({ ...base, key: `i${r.record_id}`, text: r.label, detail: r.detail || undefined });
    } else if (r.table_name === 'ordinances' && r.field === 'status') {
      if (ORDINANCE_DONE.has(r.new_value) && once(`o|${r.record_id}|${r.new_value}`)) {
        ordinances.push({ ...base, key: `o${r.record_id}-${r.new_value}`, text: r.label, detail: [r.detail, r.new_value].filter(Boolean).join(': ') });
      }
    } else if (r.table_name === 'babies' && r.field === 'status') {
      if (once(`b|${r.record_id}|${r.new_value}`)) babies.push({ ...base, key: `b${r.record_id}-${r.new_value}`, text: r.label, detail: r.new_value });
    } else if (r.table_name === 'missionary-pipeline' && r.field === 'status') {
      if (once(`m|${r.record_id}|${r.new_value}`)) missionaries.push({ ...base, key: `m${r.record_id}-${r.new_value}`, text: r.label, detail: statusName(r.new_value.replace(/^\d+-/, '')) });
    } else if (r.table_name === 'tasks' && r.field === 'done') {
      if (Number(r.new_value) === 1 && once(`t|${r.record_id}`)) tasks.push({ ...base, key: `t${r.record_id}`, text: r.label, detail: r.detail || undefined });
    }
  }

  const groups: WeeklyGroup[] = [];
  const orderIdx = (s: string) => { const i = CALLING_GROUP_ORDER.indexOf(s); return i === -1 ? 999 : i; };
  for (const [status, lines] of [...callingsByStatus].sort((a, b) => orderIdx(a[0]) - orderIdx(b[0]))) {
    groups.push({ title: statusName(status), lines });
  }
  if (interviews.length) groups.push({ title: 'Interviews completed', lines: interviews });
  if (ordinances.length) groups.push({ title: 'Ordinances', lines: ordinances });
  if (babies.length) groups.push({ title: 'Babies', lines: babies });
  if (missionaries.length) groups.push({ title: 'Missionaries', lines: missionaries });
  if (tasks.length) groups.push({ title: 'Action items done', lines: tasks });
  return groups;
}

/** Start of the most recent Sunday before today (today's Sunday counts as this week, so on a Sunday it's a week ago), local time. */
export function sinceLastSunday(now = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - (d.getDay() === 0 ? 7 : d.getDay()));
  return d;
}
