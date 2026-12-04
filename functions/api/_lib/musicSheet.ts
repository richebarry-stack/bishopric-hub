import { planMusicSheetSync, type ExistingMusicRow, type SheetTab } from '../../../shared/musicSheetSync';
import { type Ctx, type Session, getAppTimeZone, json, localNow, randomToken } from './core';

// Automatic sync from the ward's music Google Sheet. The sheet's Apps Script posts its
// year tabs here with a token (no login); the hub fills only blank fields on
// today-and-later Sundays. Admins make the token (and the script) from Sacrament Music.

const TOKEN_KEY = 'music_sheet_token_hash';
const STATUS_KEY = 'music_sheet_sync_status';

/** Last sync: when the sheet last reached the hub, and the last time it filled anything in. */
export interface MusicSheetStatus { at: string; changed_at: string | null; changes: string[] }

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function setSetting(db: D1Database, key: string, value: string) {
  await db.prepare(
    'INSERT INTO ui_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  ).bind(key, value, new Date().toISOString()).run();
}

/** No-login: the sheet's script posting its tabs. */
export async function handleMusicSheetPublic(ctx: Ctx): Promise<Response | null> {
  const { request, db, routeParts, method } = ctx;
  if (!(routeParts[0] === 'music-sheet' && routeParts[1] === 'sync' && method === 'POST')) return null;
  const token = request.headers.get('X-Sync-Token') || '';
  const stored = await db.prepare('SELECT value FROM ui_settings WHERE key = ?').bind(TOKEN_KEY).first<{ value: string }>();
  if (!token || !stored?.value || (await sha256(token)) !== stored.value) return json({ error: 'Unauthorized' }, 401);

  let body: { sheets?: SheetTab[] };
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }
  const sheets = Array.isArray(body.sheets) ? body.sheets.slice(0, 5) : [];
  const now = new Date().toISOString();
  const today = localNow(await getAppTimeZone(db)).date;
  const existing = (await db.prepare('SELECT * FROM sacrament_music WHERE meeting_date >= ?').bind(today).all<ExistingMusicRow>()).results;
  const plan = planMusicSheetSync(sheets, existing, today);

  const by = 'Music sheet';
  const stmts: D1PreparedStatement[] = [];
  for (const { date, patch } of plan.inserts) {
    const keys = Object.keys(patch);
    stmts.push(db.prepare(
      `INSERT INTO sacrament_music (meeting_date, ${keys.join(', ')}, updated_at, updated_by) VALUES (?, ${keys.map(() => '?').join(', ')}, ?, ?)`
    ).bind(date, ...keys.map(k => patch[k as keyof typeof patch]), now, by));
  }
  for (const { id, patch } of plan.updates) {
    const keys = Object.keys(patch);
    stmts.push(db.prepare(
      `UPDATE sacrament_music SET ${keys.map(k => `${k} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`
    ).bind(...keys.map(k => patch[k as keyof typeof patch]), now, by, id));
  }
  if (stmts.length) await db.batch(stmts);

  // Keep the last change list until something new changes, so the page can show it.
  const prev = await db.prepare('SELECT value FROM ui_settings WHERE key = ?').bind(STATUS_KEY).first<{ value: string }>();
  let last: MusicSheetStatus | null = null;
  try { last = prev?.value ? JSON.parse(prev.value) : null; } catch { /* ignore */ }
  const status: MusicSheetStatus = plan.changes.length
    ? { at: now, changed_at: now, changes: plan.changes.slice(0, 50) }
    : { at: now, changed_at: last?.changed_at ?? null, changes: last?.changes ?? [] };
  await setSetting(db, STATUS_KEY, JSON.stringify(status));
  return json({ ok: true, filled: plan.changes.length, changes: plan.changes });
}

/** Signed in: sync status (anyone who sees Sacrament Music) and token reset (admins). */
export async function handleMusicSheet(ctx: Ctx, session: Session): Promise<Response | null> {
  const { db, routeParts, method, url } = ctx;
  if (routeParts[0] !== 'music-sheet') return null;
  if (routeParts[1] === 'status' && method === 'GET') {
    const isMusic = session.hub === 'cal' && session.church_role === 'Music Coordinator';
    if (!isMusic && session.hub !== 'both' && session.hub !== 'bh') return json({ error: 'Forbidden' }, 403);
    const [status, token] = await Promise.all([
      db.prepare('SELECT value FROM ui_settings WHERE key = ?').bind(STATUS_KEY).first<{ value: string }>(),
      db.prepare('SELECT 1 AS ok FROM ui_settings WHERE key = ?').bind(TOKEN_KEY).first<{ ok: number }>(),
    ]);
    let parsed = null;
    try { parsed = status?.value ? JSON.parse(status.value) : null; } catch { /* ignore */ }
    return json({ configured: !!token, status: parsed });
  }
  if (routeParts[1] === 'token' && method === 'POST') {
    if (session.role !== 'admin') return json({ error: 'Forbidden' }, 403);
    const token = randomToken();
    await setSetting(db, TOKEN_KEY, await sha256(token));
    return json({ token, sync_url: `${url.origin}/api/music-sheet/sync` });
  }
  return null;
}
