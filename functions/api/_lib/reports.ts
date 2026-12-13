import { buildNotAttending, previousQuarterStart, type AttendanceMember } from '../../../shared/classAttendance';
import { SERVING_MISSIONARIES_SQL } from '../../../shared/missionaryStatus';
import { type Ctx, type Session, getAppTimeZone, json, localNow } from './core';

// Read-only reports built from synced LCR data. The per-hub access rules (hubAccess.ts)
// run first: Ward Council may read Not Attending Classes; the other hubs are refused.
export async function handleReports(ctx: Ctx, session: Session): Promise<Response | null> {
  const { db, routeParts, method } = ctx;

  // Not Attending Classes: households with nobody marked present since the previous quarter began.
  if (routeParts[0] === 'class-attendance' && routeParts[1] === 'not-attending' && method === 'GET') {
    if (session.role === 'guest') return json({ error: 'Forbidden' }, 403);
    const { date: today } = localNow(await getAppTimeZone(db));
    const since = previousQuarterStart(today);
    const { results } = await db.prepare(
      `SELECT id, first_name, last_name, preferred_first_name, preferred_last_name, head_of_house, household_position,
              address_street1, address_street2, address_city, address_state, address_postal, phone,
              class_last_present, class_roll_synced_at, out_of_ward, birth_date, baptized
       FROM ward_members WHERE active = 1`
    ).all<AttendanceMember>();
    // Missionaries out serving (MTC, mission field, on leave) aren't expected in class.
    const serving = new Set((await db.prepare(SERVING_MISSIONARIES_SQL).all<{ ward_member_id: number }>()).results.map(r => r.ward_member_id));
    const status = await db.prepare("SELECT value FROM ui_settings WHERE key = 'class_attendance_sync'").first<{ value: string }>();
    let sync: { window_from: string | null; synced_at: string | null } = { window_from: null, synced_at: null };
    try { if (status) sync = JSON.parse(status.value); } catch { /* keep defaults */ }
    return json({ today, since, window_from: sync.window_from, synced_at: sync.synced_at, households: buildNotAttending(results.filter(m => !serving.has(m.id)), since, today) });
  }
  return null;
}
