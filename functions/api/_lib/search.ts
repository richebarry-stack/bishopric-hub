// Hub search: GET /api/search?q=… (Bishopric hub). Looks through appointments,
// interviews, the Calling Pipeline, meeting agendas and notes, member needs and care,
// welfare and council topics — the pages a Bishopric hub account can already open.
import { type Ctx, type Session, json } from './core';
import { type SearchHit, interviewPath, likePattern, schedulePath, searchWords, snippet } from '../../../shared/hubSearch';
import { isYouthEntry } from '../../../shared/youthCallings';

interface Source {
  group: string;
  table: string;
  /** Text columns searched (and shown in the snippet). */
  fields: string[];
  date: string;
  title: string;
  detail?: string;
  where?: string;
  extra?: string[];
  path: (r: Row) => string;
  hub?: 'wc';
}
type Row = Record<string, unknown> & { id: number; d: string | null; t: string | null; x: string | null; txt: string | null };

const day = (col: string) => `substr(${col}, 1, 10)`;

const SOURCES: Source[] = [
  { group: 'appointments', table: 'schedule_entries', fields: ['title', 'notes'], date: 'date', title: 'title',
    detail: "CASE WHEN all_day = 1 THEN 'All day' ELSE start_time || '–' || end_time END", extra: ['calendars'],
    path: r => schedulePath(r.calendars as string) },
  { group: 'interviews', table: 'interview_pipeline', fields: ['member', 'type_of_interview', 'notes', 'comments', 'assigned_to'],
    date: `COALESCE(${day('last_interview_datetime')}, next_interview_date, ${day('updated_at')})`,
    title: "member || ' — ' || COALESCE(type_of_interview, '')", detail: 'status', extra: ['type_of_interview'],
    path: r => interviewPath(r.type_of_interview as string) },
  { group: 'callings', table: 'calling_pipeline', fields: ['member', 'calling', 'notes', 'organization'],
    date: `COALESCE(sustained_date, ${day('updated_at')}, ${day('created_at')})`,
    title: "member || ' — ' || COALESCE(calling, '')", detail: "type || ': ' || status", extra: ['calling', 'organization', 'ward_member_id'],
    path: () => '/calling-pipeline' },
  { group: 'bishopric', table: 'bishopric_agenda_items', fields: ['item', 'notes'], date: 'meeting_date', title: 'item',
    detail: "'Agenda item'", path: () => '/bishopric-meetings' },
  { group: 'bishopric', table: 'bishopric_meetings', fields: ['minutes', 'notes', 'spiritual_thought', 'updates_announcements', 'handbook_training', 'opening_prayer', 'closing_prayer'],
    date: 'date', title: "'Bishopric meeting'", detail: "'Meeting notes'", path: () => '/bishopric-meetings' },
  { group: 'bishopric', table: 'bishopric_move_items', fields: ['item'], date: 'meeting_date', title: 'item',
    detail: "CASE kind WHEN 'move_in' THEN 'Move-in' WHEN 'move_out' THEN 'Move-out' ELSE 'Move' END", path: () => '/bishopric-meetings' },
  { group: 'tasks', table: 'tasks', fields: ['task', 'notes', 'assigned_to'], date: `COALESCE(created_date, ${day('created_at')})`, title: 'task',
    detail: "CASE WHEN done = 1 THEN 'Done' ELSE 'Open' END || CASE WHEN COALESCE(assigned_to, '') <> '' THEN ' · ' || assigned_to ELSE '' END",
    path: () => '/tasks' },
  { group: 'members', table: 'member_needs', fields: ['who', 'what', 'notes', 'next_steps'], date: day('created_at'),
    title: "who || CASE WHEN COALESCE(what, '') <> '' THEN ' — ' || what ELSE '' END", detail: "CASE WHEN resolved = 1 THEN 'Member need · resolved' ELSE 'Member need' END",
    path: () => '/member-needs' },
  { group: 'members', table: 'member_care', fields: ['member_name', 'notes'], date: 'added_date', title: 'member_name',
    detail: "'New & returning members'", where: 'COALESCE(deleted, 0) = 0', path: () => '/member-care' },
  { group: 'welfare', table: 'welfare_cases', fields: ['member_name', 'help_type', 'notes'], date: day('updated_at'),
    title: "member_name || CASE WHEN COALESCE(help_type, '') <> '' THEN ' — ' || help_type ELSE '' END", detail: 'status', path: () => '/welfare' },
  { group: 'yc', table: 'yc_meetings', fields: ['agenda', 'notes'], date: 'date', title: "'Youth council meeting'", path: () => '/yc-meetings' },
  { group: 'yc', table: 'yc_discussion_topics', fields: ['organization', 'status', 'next_steps', 'help_needed'], date: 'meeting_date',
    title: "COALESCE(organization, 'Discussion topic')", detail: "'Discussion topic'", path: () => '/yc-meetings' },
  { group: 'wc', table: 'wc_meetings', fields: ['notes', 'spiritual_thought', 'opening_prayer', 'closing_prayer'], date: 'date',
    title: "'Ward council meeting'", path: () => '/wc-meetings', hub: 'wc' },
  { group: 'wc', table: 'wc_discussion_topics', fields: ['topic', 'organization', 'next_steps', 'help_needed'], date: 'meeting_date',
    title: "COALESCE(topic, 'Discussion topic')", detail: 'organization', path: () => '/wc-discussion-topics', hub: 'wc' },
  { group: 'wc', table: 'wc_family_needs', fields: ['family_name', 'details', 'assignments'], date: day('updated_at'),
    title: 'family_name', detail: "'Family need' || CASE WHEN COALESCE(status, '') <> '' THEN ' · ' || status ELSE '' END", path: () => '/wc-family-needs', hub: 'wc' },
];

const PER_SOURCE = 100;

export async function handleSearch(ctx: Ctx, session: Session): Promise<Response | null> {
  const { db, url, routeParts, method } = ctx;
  if (routeParts[0] !== 'search' || routeParts.length !== 1 || method !== 'GET') return null;
  if (session.role === 'guest' || !(session.hub === 'both' || session.hub === 'bh')) return json({ error: 'Forbidden' }, 403);
  const q = (url.searchParams.get('q') || '').slice(0, 200);
  const words = searchWords(q);
  if (words.join('').length < 2) return json({ q, hits: [] });

  const hits: SearchHit[] = [];
  let youthOf: ((r: Row) => boolean) | null = null;
  for (const s of SOURCES) {
    const txt = s.fields.map(f => `COALESCE(${f}, '')`).join(" || ' ' || ");
    const where = [...words.map(() => `(${txt}) LIKE ? ESCAPE '\\'`), ...(s.where ? [s.where] : [])].join(' AND ');
    const cols = [`id`, `${s.date} AS d`, `${s.title} AS t`, `${s.detail ?? "''"} AS x`, `${txt} AS txt`, ...(s.extra ?? [])].join(', ');
    let rows: Row[];
    try {
      rows = (await db.prepare(`SELECT ${cols} FROM ${s.table} WHERE ${where} ORDER BY d DESC, id DESC LIMIT ${PER_SOURCE}`)
        .bind(...words.map(likePattern)).all<Row>()).results;
    } catch { continue; } // a table this database doesn't have yet
    if (s.table === 'calling_pipeline' && rows.length && !youthOf) {
      const today = new Date().toISOString().slice(0, 10);
      const births = new Map((await db.prepare('SELECT id, birth_date FROM ward_members').all<{ id: number; birth_date: string | null }>()).results.map(m => [m.id, m]));
      youthOf = r => isYouthEntry(r.ward_member_id ? births.get(Number(r.ward_member_id)) : null, r.calling as string, today, r.organization as string);
    }
    for (const r of rows) {
      hits.push({
        group: s.group, id: r.id, date: r.d ? String(r.d).slice(0, 10) : null,
        title: String(r.t ?? '').trim() || '(untitled)', detail: String(r.x ?? '').trim(),
        snippet: snippet(String(r.txt ?? ''), words),
        path: s.table === 'calling_pipeline' ? `${youthOf?.(r) ? '/youth-calling-pipeline' : '/calling-pipeline'}?entry=${r.id}` : s.path(r),
        ...(s.hub ? { hub: s.hub } : {}),
      });
    }
  }
  // Newest first within each group.
  hits.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  return json({ q, hits });
}
