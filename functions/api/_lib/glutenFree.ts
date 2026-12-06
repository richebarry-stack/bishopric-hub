// Gluten Free page (/api/gluten-free): who in the ward is gluten free, for the Bishopric,
// Ward Council and Youth Council hubs. The Ward Council and Youth Council hubs can't read
// the roster, so this hands out names only (no birthdates, addresses or other details).
import { json, type Ctx, type Session } from './core';

const ALLOWED_HUBS = new Set(['both', 'bh', 'wc', 'yc']);

export interface GlutenFreeMember { id: number; name: string; gluten_free: boolean; current: boolean }

export async function handleGlutenFree(ctx: Ctx, session: Session): Promise<Response | null> {
  const { db, routeParts, method, request } = ctx;
  if (routeParts[0] !== 'gluten-free') return null;
  if (session.role === 'guest' || !ALLOWED_HUBS.has(session.hub)) return json({ error: 'Forbidden' }, 403);

  // Everyone on the ward list (for picking), plus anyone marked who has since moved out.
  if (method === 'GET' && !routeParts[1]) {
    const { results } = await db.prepare(
      `SELECT id, first_name, last_name, preferred_first_name, preferred_last_name, active, out_of_ward, gluten_free
         FROM ward_members
        WHERE (active = 1 AND COALESCE(out_of_ward, 0) = 0) OR gluten_free = 1`
    ).all<{ id: number; first_name: string; last_name: string; preferred_first_name: string | null; preferred_last_name: string | null; active: number; out_of_ward: number | null; gluten_free: number }>();
    const members: GlutenFreeMember[] = results.map(m => ({
      id: m.id,
      name: `${(m.preferred_last_name || m.last_name || '').trim()}, ${(m.preferred_first_name || m.first_name || '').trim()}`,
      gluten_free: !!m.gluten_free,
      current: !!m.active && !m.out_of_ward,
    })).sort((a, b) => a.name.localeCompare(b.name));
    return json(members);
  }

  if (method === 'PUT' && routeParts[1]) {
    const id = Number(routeParts[1]);
    const body = await request.json().catch(() => ({})) as { gluten_free?: unknown };
    if (!Number.isInteger(id) || typeof body.gluten_free !== 'boolean') return json({ error: 'Send { gluten_free: true | false }' }, 400);
    const res = await db.prepare('UPDATE ward_members SET gluten_free = ? WHERE id = ?').bind(body.gluten_free ? 1 : 0, id).run();
    if (!res.meta.changes) return json({ error: 'Member not found' }, 404);
    return json({ ok: true });
  }
  return json({ error: 'Not found' }, 404);
}
