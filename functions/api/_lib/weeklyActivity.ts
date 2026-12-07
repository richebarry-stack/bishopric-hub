// Bishopric Dashboard "This Past Week" (/api/weekly-activity?since=ISO): what changed
// since the given time — the activity log (shared/activityLog.ts), plus Calling Pipeline
// status history from before the log existed.
import type { ActivityRow } from '../../../shared/activityLog';
import { stripBold } from '../nameMatch';
import { json, type Ctx, type Session } from './core';

const BISHOPRIC_HUBS = new Set(['both', 'bh']);

export async function handleWeeklyActivity(ctx: Ctx, session: Session): Promise<Response | null> {
  const { db, routeParts, method, url } = ctx;
  if (routeParts[0] !== 'weekly-activity' || method !== 'GET') return null;
  if (session.role === 'guest' || !BISHOPRIC_HUBS.has(session.hub || 'both')) return json({ error: 'Forbidden' }, 403);
  const since = url.searchParams.get('since') || '';
  if (!/^\d{4}-\d{2}-\d{2}T/.test(since)) return json({ error: 'Send ?since=<ISO time>' }, 400);

  const started = (await db.prepare("SELECT value FROM ui_settings WHERE key = 'activity_log_started'").first<{ value: string }>())?.value
    || '9999-12-31';
  const [log, history] = await Promise.all([
    db.prepare(
      `SELECT table_name, record_id, label, detail, field, old_value, new_value, changed_at, changed_by
       FROM activity_log WHERE changed_at >= ? ORDER BY changed_at DESC LIMIT 1000`
    ).bind(since).all<ActivityRow>(),
    db.prepare(
      `SELECT h.calling_id AS record_id, h.old_value, h.new_value, h.changed_at, h.changed_by, c.member, c.calling, c.type
       FROM calling_pipeline_history h JOIN calling_pipeline c ON c.id = h.calling_id
       WHERE h.field = 'Status' AND h.changed_at >= ? AND h.changed_at < ? ORDER BY h.changed_at DESC LIMIT 1000`
    ).bind(since, started).all<{ record_id: number; old_value: string | null; new_value: string | null; changed_at: string; changed_by: string; member: string | null; calling: string | null; type: string | null }>(),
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
