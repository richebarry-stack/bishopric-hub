// Bishopric Dashboard "This Past Week" (/api/weekly-activity?since=ISO&until=ISO): what changed
// from since up to (not including) until, or up to now without until — the activity log (shared/activityLog.ts), plus Calling Pipeline
// status history from before the log existed.
import { DEFAULT_WEEK_START, WEEK_DAYS, type ActivityRow } from '../../../shared/activityLog';
import { stripBold } from '../nameMatch';
import { json, type Ctx, type Session } from './core';

const BISHOPRIC_HUBS = new Set(['both', 'bh']);

export async function handleWeeklyActivity(ctx: Ctx, session: Session): Promise<Response | null> {
  const { db, routeParts, method, url } = ctx;
  if (routeParts[0] !== 'weekly-activity') return null;
  if (session.role === 'guest' || !BISHOPRIC_HUBS.has(session.hub || 'both')) return json({ error: 'Forbidden' }, 403);

  // When the card's week starts (/api/weekly-activity/settings): read by the Dashboard, set by admins.
  if (routeParts[1] === 'settings') {
    if (method === 'GET') {
      const row = await db.prepare("SELECT value FROM ui_settings WHERE key = 'weekly_activity_start'").first<{ value: string }>();
      const saved = row?.value ? JSON.parse(row.value) as { weekday?: string; hour?: number } : {};
      return json({
        weekday: WEEK_DAYS.includes(saved.weekday as typeof WEEK_DAYS[number]) ? saved.weekday : DEFAULT_WEEK_START.weekday,
        hour: typeof saved.hour === 'number' ? saved.hour : DEFAULT_WEEK_START.hour,
      });
    }
    if (method === 'PUT') {
      if (session.role !== 'admin') return json({ error: 'Admin only' }, 403);
      const body = await ctx.request.json() as { weekday?: string; hour?: number };
      if (!WEEK_DAYS.includes(body.weekday as typeof WEEK_DAYS[number])) return json({ error: 'weekday must be one of Sun..Sat' }, 400);
      if (typeof body.hour !== 'number' || !Number.isInteger(body.hour) || body.hour < 0 || body.hour > 23) return json({ error: 'hour must be 0-23' }, 400);
      await db.prepare(
        "INSERT INTO ui_settings (key, value, updated_at) VALUES ('weekly_activity_start', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
      ).bind(JSON.stringify({ weekday: body.weekday, hour: body.hour }), new Date().toISOString()).run();
      return json({ ok: true });
    }
    return json({ error: 'Method not allowed' }, 405);
  }
  if (method !== 'GET' || routeParts[1]) return null;
  const since = url.searchParams.get('since') || '';
  if (!/^\d{4}-\d{2}-\d{2}T/.test(since)) return json({ error: 'Send ?since=<ISO time>' }, 400);
  const until = url.searchParams.get('until') || '9999-12-31';
  if (until !== '9999-12-31' && !/^\d{4}-\d{2}-\d{2}T/.test(until)) return json({ error: 'until must be an ISO time' }, 400);

  const started = (await db.prepare("SELECT value FROM ui_settings WHERE key = 'activity_log_started'").first<{ value: string }>())?.value
    || '9999-12-31';
  // History rows fill in only before the log began, and never past until.
  const historyUntil = started < until ? started : until;
  const [log, history] = await Promise.all([
    db.prepare(
      `SELECT table_name, record_id, label, detail, field, old_value, new_value, changed_at, changed_by
       FROM activity_log WHERE changed_at >= ? AND changed_at < ? ORDER BY changed_at DESC LIMIT 1000`
    ).bind(since, until).all<ActivityRow>(),
    db.prepare(
      `SELECT h.calling_id AS record_id, h.old_value, h.new_value, h.changed_at, h.changed_by, c.member, c.calling, c.type
       FROM calling_pipeline_history h JOIN calling_pipeline c ON c.id = h.calling_id
       WHERE h.field = 'Status' AND h.changed_at >= ? AND h.changed_at < ? ORDER BY h.changed_at DESC LIMIT 1000`
    ).bind(since, historyUntil).all<{ record_id: number; old_value: string | null; new_value: string | null; changed_at: string; changed_by: string; member: string | null; calling: string | null; type: string | null }>(),
  ]);
  const clean = (v: string | null) => (!v || v === '—' ? '' : v);
  const fromHistory: ActivityRow[] = history.results.map(h => ({
    table_name: 'calling-pipeline', record_id: h.record_id,
    label: [stripBold(h.member || '').trim(), (h.calling || '').trim()].filter(Boolean).join(' — '),
    detail: h.type || 'Calling', field: 'status', old_value: clean(h.old_value), new_value: clean(h.new_value),
    changed_at: h.changed_at, changed_by: h.changed_by,
  }));
  return json([...log.results, ...fromHistory]);
}
