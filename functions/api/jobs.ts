// Shared daily automation jobs, run via a "lazy cron" (functions/api/[[route]].ts
// triggers this once per 24h on any authenticated request, since Cloudflare Pages
// Functions don't support scheduled/cron triggers directly).

import { ROTATION_FIELDS, roleHolder, type RotationPeople } from '../../shared/bishopricRotation';
import { planYouthScheduleSync, type YouthNameFields } from '../../shared/youthScheduleSync';
import { SERVING_MISSIONARIES_SQL } from '../../shared/missionaryStatus';
import { officeRank } from '../../shared/covenantPath';
import { isEldersQuorumHandled } from '../../shared/eqCallings';
import { getAppTimeZone, localNow } from './_lib/core';
import type { ActivityRow } from '../../shared/activityLog';

interface JobResult {
  ok: boolean;
  error?: string;
  // One line per record the job changed, shown on the Automation page.
  changes?: string[];
  [key: string]: unknown;
}

/** Regenerates the `conducting` field on sacrament_themes for the next 12 months from rotating_assignments. */
export async function syncConduct(db: D1Database, todayStr: string): Promise<JobResult> {
  const usersResult = await db.prepare('SELECT name, church_role FROM users').all();
  const roleByLastName = new Map<string, string>();
  for (const u of usersResult.results as { name: string; church_role: string }[]) {
    if (!u.name) continue;
    const lastName = u.name.trim().split(/\s+/).pop();
    if (lastName) roleByLastName.set(lastName, u.church_role || '');
  }
  const formatConductor = (rawName: string): string => {
    const lastName = rawName.trim().split(/\s+/).pop() || rawName;
    const title = roleByLastName.get(lastName) === 'Bishop' ? 'Bishop' : 'Brother';
    return `${title} ${lastName}`;
  };

  const assignmentMap = new Map<string, string>(); // month abbr -> formatted name
  const assignmentsResult = await db.prepare('SELECT month, plan_conduct FROM rotating_assignments').all();
  for (const a of assignmentsResult.results as { month: string; plan_conduct: string }[]) {
    if (a.month && a.plan_conduct) {
      const key = a.month.trim().slice(0, 3);
      assignmentMap.set(key.charAt(0).toUpperCase() + key.slice(1).toLowerCase(), formatConductor(a.plan_conduct.trim()));
    }
  }
  if (assignmentMap.size === 0) return { ok: true, created: 0, updated: 0 };
  const TITLED_RE = /^(Bishop|Brother|Sister)\s/i;

  const themesResult = await db.prepare('SELECT id, meeting_date, conducting FROM sacrament_themes').all();
  const themeMap = new Map<string, { id: number; conducting: string | null }>();
  for (const t of themesResult.results as { id: number; meeting_date: string; conducting: string | null }[]) {
    if (t.meeting_date) themeMap.set(t.meeting_date.slice(0, 10), { id: t.id, conducting: t.conducting });
  }

  const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n: number) => String(n).padStart(2, '0');
  const now = new Date().toISOString();
  const [startYear, startMonthNum] = todayStr.split('-').map(Number);

  const stmts: D1PreparedStatement[] = [];
  const changes: string[] = [];
  let created = 0, updated = 0;

  for (let i = 0; i < 12; i++) {
    const monthIdx = (startMonthNum - 1 + i) % 12; // 0-based
    const year = startYear + Math.floor((startMonthNum - 1 + i) / 12);
    const assignment = assignmentMap.get(MONTH_ABBR[monthIdx]);
    if (!assignment) continue;

    const firstDay = new Date(year, monthIdx, 1);
    const firstSundayDay = 1 + (7 - firstDay.getDay()) % 7;

    for (let day = firstSundayDay; day <= 37; day += 7) {
      const probe = new Date(year, monthIdx, day);
      if (probe.getMonth() !== monthIdx) break;
      const dateStr = `${year}-${pad(monthIdx + 1)}-${pad(day)}`;
      if (dateStr < todayStr) continue;

      const existing = themeMap.get(dateStr);
      if (existing) {
        const cur = (existing.conducting || '').trim();
        if (!cur) {
          stmts.push(db.prepare('UPDATE sacrament_themes SET conducting = ?, updated_at = ? WHERE id = ?').bind(assignment, now, existing.id));
          changes.push(`${dateStr}: conducting set to ${assignment}`);
          updated++;
        } else if (!TITLED_RE.test(cur)) {
          stmts.push(db.prepare('UPDATE sacrament_themes SET conducting = ?, updated_at = ? WHERE id = ?').bind(formatConductor(cur), now, existing.id));
          changes.push(`${dateStr}: conducting "${cur}" changed to ${formatConductor(cur)}`);
          updated++;
        }
      } else {
        stmts.push(db.prepare('INSERT INTO sacrament_themes (meeting_date, conducting, theme, references_text, meeting_link, stake_business, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(dateStr, assignment, '', '', '', '', now));
        changes.push(`${dateStr}: added meeting, conducting ${assignment}`);
        created++;
        themeMap.set(dateStr, { id: -1, conducting: assignment });
      }
    }
  }

  if (stmts.length > 0) await db.batch(stmts);
  return { ok: true, created, updated, changes };
}

/** Defaults the Presiding field on future sacrament meetings to "Bishop <lastname>"
 * whenever it's blank — never overwrites a value someone has already set (that only
 * happens immediately, as a direct effect of assigning a new Bishop — see
 * resetFuturePresidingToBishop in functions/api/[[route]].ts). */
export async function syncPresiding(db: D1Database, todayStr: string): Promise<JobResult> {
  const bishop = await db.prepare("SELECT name FROM users WHERE church_role = 'Bishop' LIMIT 1").first<{ name: string }>();
  if (!bishop?.name) return { ok: true, updated: 0 };
  const lastName = bishop.name.trim().split(/\s+/).pop() || bishop.name;
  const blank = (await db.prepare(
    "SELECT meeting_date FROM sacrament_themes WHERE meeting_date >= ? AND (presiding IS NULL OR presiding = '') ORDER BY meeting_date"
  ).bind(todayStr).all<{ meeting_date: string }>()).results;
  if (blank.length === 0) return { ok: true, updated: 0, changes: [] };
  const result = await db.prepare(
    "UPDATE sacrament_themes SET presiding = ?, updated_at = ? WHERE meeting_date >= ? AND (presiding IS NULL OR presiding = '')"
  ).bind(`Bishop ${lastName}`, new Date().toISOString(), todayStr).run();
  return { ok: true, updated: result.meta.changes ?? 0, changes: blank.map(r => `${r.meeting_date.slice(0, 10)}: presiding set to Bishop ${lastName}`) };
}

/** Purges expired login sessions. */
export async function cleanupSessions(db: D1Database): Promise<JobResult> {
  const result = await db.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')").run();
  return { ok: true, deleted: result.meta.changes ?? 0 };
}

/** Purges login-attempt records older than a day (the rate-limit window is 15 minutes). */
export async function cleanupLoginAttempts(db: D1Database): Promise<JobResult> {
  const result = await db.prepare("DELETE FROM login_attempts WHERE attempted_at < datetime('now', '-1 day')").run();
  return { ok: true, deleted: result.meta.changes ?? 0 };
}

/** Purges stale presence rows. Freshness for display is already enforced at read
 * time (<90s); this is just table hygiene for users who never come back. */
export async function cleanupPresence(db: D1Database): Promise<JobResult> {
  // presence.updated_at is stamped with JS ISO strings (see the /api/presence handler),
  // so the cutoff must be computed the same way rather than with SQLite's datetime().
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const result = await db.prepare('DELETE FROM presence WHERE updated_at < ?').bind(cutoff).run();
  return { ok: true, deleted: result.meta.changes ?? 0 };
}

// Duplicated from the frontend's computeAge/computeYouthAge in
// src/pages/InterviewPipeline.tsx (pure date math, same reasoning as the
// hub/calling constants already duplicated server-side in functions/api/[[route]].ts).
function computeAge(birthDate: string, asOf: Date): number {
  const bd = new Date(birthDate.slice(0, 10) + 'T12:00:00');
  let age = asOf.getFullYear() - bd.getFullYear();
  const m = asOf.getMonth() - bd.getMonth();
  if (m < 0 || (m === 0 && asOf.getDate() < bd.getDate())) age--;
  return age;
}

// Youth eligibility ends September 1 of the year they turn 18.
function computeYouthAge(birthDate: string, now: Date): number | null {
  const bd = new Date(birthDate.slice(0, 10) + 'T12:00:00');
  const ageOutDate = new Date(bd.getFullYear() + 18, 8, 1);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  if (today >= ageOutDate) return null;
  return computeAge(birthDate, now);
}

/** Ensures every active youth (ages 12-17) has exactly one linked interview_pipeline
 * row, bucketed into 'Youth 12-15' or 'Youth 16-17', correcting the bucket as they
 * age. Both brackets get an interview every 6 months per the Handbook — 12-15
 * alternates between the bishop and an assigned counselor, 16-17 is the bishop both
 * times — so new rows default assigned_to to the bishop as a starting point; the
 * bishopric reassigns to the counselor for the 12-15 group's alternate interview.
 * Adopts a matching unlinked legacy row by name if one exists, otherwise creates a
 * new one. Never touches status/dates/assigned_to on already-existing rows.
 * In June, removes the row of anyone 18 or older; an 18-year-old never gets a new row.
 * Missionaries who are serving and Melchizedek Priesthood holders are removed any time. */
export async function syncYouthInterviews(db: D1Database, now = new Date()): Promise<JobResult> {
  const nowIso = now.toISOString();

  const membersResult = await db.prepare(
    "SELECT id, last_name, first_name, birth_date, priesthood_office FROM ward_members WHERE active = 1 AND birth_date IS NOT NULL AND birth_date != ''"
  ).all<{ id: number; last_name: string; first_name: string; birth_date: string; priesthood_office: string | null }>();

  const existingResult = await db.prepare(
    "SELECT id, ward_member_id, member, type_of_interview FROM interview_pipeline WHERE type_of_interview IN ('Youth 12-15', 'Youth 16-17')"
  ).all<{ id: number; ward_member_id: number | null; member: string; type_of_interview: string }>();

  const bishop = await db.prepare("SELECT name FROM users WHERE church_role = 'Bishop' LIMIT 1").first<{ name: string }>();
  const bishopName = bishop?.name ?? '';

  const linkedByWardMemberId = new Map<number, { id: number; type_of_interview: string; member: string }>();
  const unlinkedByName = new Map<string, { id: number }>();
  for (const row of existingResult.results) {
    if (row.ward_member_id) linkedByWardMemberId.set(row.ward_member_id, { id: row.id, type_of_interview: row.type_of_interview, member: row.member });
    else unlinkedByName.set(row.member.trim().toLowerCase(), { id: row.id });
  }

  const stmts: D1PreparedStatement[] = [];
  const changes: string[] = [];
  let created = 0, updated = 0, linked = 0;

  // Each June (the end of the school year), anyone 18 or older leaves the youth list.
  const removedIds = new Set<number>();
  if (now.getMonth() === 5) {
    const linkedRows = await db.prepare(
      "SELECT ip.id, ip.member, wm.birth_date FROM interview_pipeline ip JOIN ward_members wm ON wm.id = ip.ward_member_id WHERE ip.type_of_interview IN ('Youth 12-15', 'Youth 16-17') AND wm.birth_date IS NOT NULL AND wm.birth_date != ''"
    ).all<{ id: number; member: string; birth_date: string }>();
    for (const r of linkedRows.results) {
      if (computeAge(r.birth_date, now) < 18) continue;
      stmts.push(db.prepare('DELETE FROM interview_pipeline WHERE id = ?').bind(r.id));
      changes.push(`${r.member}: removed (18, June)`);
      removedIds.add(r.id);
    }
  }

  // Anyone the Missionary Pipeline shows as serving (MTC, mission field, on leave), or
  // who has received the Melchizedek Priesthood, leaves the youth list right away
  // instead of waiting for June, and isn't added back.
  const serving = new Set((await db.prepare(SERVING_MISSIONARIES_SQL).all<{ ward_member_id: number }>()).results.map(r => r.ward_member_id));

  for (const wm of membersResult.results) {
    const age = computeYouthAge(wm.birth_date, now);
    if (age === null || age < 12) continue;
    const type = age >= 16 ? 'Youth 16-17' : 'Youth 12-15';
    const legalName = wm.first_name ? `${wm.last_name}, ${wm.first_name}` : wm.last_name;

    const linkedRow = linkedByWardMemberId.get(wm.id);
    if (linkedRow && removedIds.has(linkedRow.id)) continue;
    const leaving = serving.has(wm.id) ? 'serving a mission'
      : officeRank(wm.priesthood_office) === 4 ? 'Melchizedek Priesthood' : null;
    if (leaving) {
      if (linkedRow) {
        stmts.push(db.prepare('DELETE FROM interview_pipeline WHERE id = ?').bind(linkedRow.id));
        changes.push(`${linkedRow.member}: removed (${leaving})`);
        removedIds.add(linkedRow.id);
      }
      continue;
    }
    if (linkedRow) {
      if (linkedRow.type_of_interview !== type || linkedRow.member !== legalName) {
        stmts.push(db.prepare('UPDATE interview_pipeline SET type_of_interview = ?, member = ?, updated_at = ? WHERE id = ?').bind(type, legalName, nowIso, linkedRow.id));
        changes.push(linkedRow.type_of_interview !== type
          ? `${legalName}: moved from ${linkedRow.type_of_interview} to ${type}`
          : `${legalName}: name updated (was ${linkedRow.member})`);
        updated++;
      }
      continue;
    }

    // An 18-year-old's row is never re-created once it's been removed (in June, or by hand).
    if (age >= 18) continue;
    const unlinkedRow = unlinkedByName.get(legalName.trim().toLowerCase());
    if (unlinkedRow) {
      stmts.push(db.prepare('UPDATE interview_pipeline SET ward_member_id = ?, type_of_interview = ?, updated_at = ? WHERE id = ?').bind(wm.id, type, nowIso, unlinkedRow.id));
      changes.push(`${legalName}: linked existing interview to ward member (${type})`);
      linked++;
      continue;
    }

    stmts.push(db.prepare(
      'INSERT INTO interview_pipeline (member, type_of_interview, status, assigned_to, ward_member_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(legalName, type, 'Unassigned', bishopName, wm.id, nowIso, nowIso));
    changes.push(`${legalName}: added (${type})`);
    created++;
  }

  if (stmts.length > 0) await db.batch(stmts);
  return { ok: true, created, updated, linked, removed: removedIds.size, changes };
}

/** Keeps a "Setting Apart" interview_pipeline row in sync with every calling_pipeline
 * row that has reached Sustained/Set apart but hasn't had its setting apart recorded
 * in LCR yet. Auto-created rows are Unassigned (the bishopric assigns each one
 * manually, since who performs it varies by calling) and linked via calling_id.
 * Removed once the calling leaves that state (recorded, released, deleted, or moved
 * back before Sustained) or the calling row itself is deleted. Manually-created
 * "Setting Apart" rows (calling_id NULL) are never touched. Elders quorum callings are
 * left out: the elders quorum presidency sets them apart. */
export async function syncSettingApartInterviews(db: D1Database): Promise<JobResult> {
  const nowIso = new Date().toISOString();

  const desiredResult = await db.prepare(
    "SELECT id, member, calling, organization FROM calling_pipeline WHERE type = 'Calling' AND status IN ('6. Sustained', '7. Set apart') AND set_apart_recorded = 0"
  ).all<{ id: number; member: string; calling: string; organization: string | null }>();
  // The elders quorum presidency sets apart elders quorum callings, so the bishopric has no interview for them.
  const desired = new Map(desiredResult.results
    .filter(r => !isEldersQuorumHandled(r.calling, r.organization))
    .map(r => [r.id, r.member.replace(/\*\*/g, '').trim()]));

  const existingResult = await db.prepare(
    "SELECT id, calling_id, member FROM interview_pipeline WHERE type_of_interview = 'Setting Apart' AND calling_id IS NOT NULL"
  ).all<{ id: number; calling_id: number; member: string }>();

  const stmts: D1PreparedStatement[] = [];
  const changes: string[] = [];
  let created = 0, removed = 0;

  const existingCallingIds = new Set(existingResult.results.map(r => r.calling_id));
  for (const [callingId, member] of desired) {
    if (existingCallingIds.has(callingId)) continue;
    stmts.push(db.prepare(
      'INSERT INTO interview_pipeline (member, type_of_interview, status, assigned_to, setup_status, calling_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(member, 'Setting Apart', 'Unassigned', '', 'Not started', callingId, nowIso, nowIso));
    changes.push(`${member}: added`);
    created++;
  }

  for (const row of existingResult.results) {
    if (!desired.has(row.calling_id)) {
      stmts.push(db.prepare('DELETE FROM interview_pipeline WHERE id = ?').bind(row.id));
      changes.push(`${row.member}: removed`);
      removed++;
    }
  }

  if (stmts.length > 0) await db.batch(stmts);
  return { ok: true, created, removed, changes };
}

/** Keeps a "Calling" interview_pipeline row in sync with every calling_pipeline row
 * that's reached "3. Approved and assigned" — that's the point a bishopric member
 * needs to actually extend the call, so it surfaces on Other Interviews. Assigned
 * to whoever is assigned on the calling record, kept current if that's reassigned.
 * Removed once the calling moves past that status (forward or back) or is deleted.
 * Manually-created "Calling" rows (calling_id NULL) are never touched. */
export async function syncCallingInterviews(db: D1Database): Promise<JobResult> {
  const nowIso = new Date().toISOString();

  const desiredResult = await db.prepare(
    "SELECT id, member, assigned_to FROM calling_pipeline WHERE type = 'Calling' AND status = '3. Approved and assigned'"
  ).all<{ id: number; member: string; assigned_to: string | null }>();
  const desired = new Map(desiredResult.results.map(r => [r.id, { member: r.member.replace(/\*\*/g, '').trim(), assignedTo: r.assigned_to || '' }]));

  const existingResult = await db.prepare(
    "SELECT id, calling_id, assigned_to, member FROM interview_pipeline WHERE type_of_interview = 'Calling' AND calling_id IS NOT NULL"
  ).all<{ id: number; calling_id: number; assigned_to: string | null; member: string }>();

  const stmts: D1PreparedStatement[] = [];
  const changes: string[] = [];
  let created = 0, removed = 0, updated = 0;

  const existingByCallingId = new Map(existingResult.results.map(r => [r.calling_id, r]));
  for (const [callingId, info] of desired) {
    const existing = existingByCallingId.get(callingId);
    if (!existing) {
      stmts.push(db.prepare(
        'INSERT INTO interview_pipeline (member, type_of_interview, status, assigned_to, setup_status, calling_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(info.member, 'Calling', info.assignedTo ? 'Assigned' : 'Unassigned', info.assignedTo, 'Not started', callingId, nowIso, nowIso));
      changes.push(`${info.member}: added${info.assignedTo ? `, assigned to ${info.assignedTo}` : ''}`);
      created++;
    } else if ((existing.assigned_to || '') !== info.assignedTo) {
      stmts.push(db.prepare('UPDATE interview_pipeline SET assigned_to = ?, updated_at = ? WHERE id = ?').bind(info.assignedTo, nowIso, existing.id));
      changes.push(`${existing.member}: reassigned from ${existing.assigned_to || '(nobody)'} to ${info.assignedTo || '(nobody)'}`);
      updated++;
    }
  }

  for (const row of existingResult.results) {
    if (!desired.has(row.calling_id)) {
      stmts.push(db.prepare('DELETE FROM interview_pipeline WHERE id = ?').bind(row.id));
      changes.push(`${row.member}: removed`);
      removed++;
    }
  }

  if (stmts.length > 0) await db.batch(stmts);
  return { ok: true, created, removed, updated, changes };
}

// Aaronic Priesthood advancement age -> ordinance type, per General Handbook guidance.
const ADVANCEMENT_AGES: Record<number, string> = { 12: 'Deacon', 14: 'Teacher', 16: 'Priest' };

/** In December, gets ahead of next year's Aaronic Priesthood advancements (Deacon,
 * Teacher, Priest) by auto-tracking every active young man who will turn 12, 14, or
 * 16 next calendar year — a heads-up a month before the year turns, rather than
 * waiting for the "suggested this year" box on the Ordinances page to pick them up
 * in January. Idempotent (skips already-tracked members); a no-op outside December. */
export async function syncOrdinanceCandidates(db: D1Database): Promise<JobResult> {
  const now = new Date();
  if (now.getMonth() !== 11) return { ok: true, skipped: 'not December' };
  const nextYear = now.getFullYear() + 1;
  const nowIso = now.toISOString();

  const membersResult = await db.prepare(
    "SELECT first_name, last_name, birth_date FROM ward_members WHERE active = 1 AND gender = 'M' AND birth_date IS NOT NULL AND birth_date != ''"
  ).all<{ first_name: string; last_name: string; birth_date: string }>();

  const existingResult = await db.prepare(
    "SELECT member_name, ordinance_type FROM ordinances WHERE ordinance_type IN ('Deacon', 'Teacher', 'Priest')"
  ).all<{ member_name: string; ordinance_type: string }>();
  const tracked = new Set(existingResult.results.map(r => `${r.member_name.trim().toLowerCase()}|${r.ordinance_type}`));

  const stmts: D1PreparedStatement[] = [];
  const changes: string[] = [];
  let created = 0;
  for (const wm of membersResult.results) {
    const birthYear = parseInt(wm.birth_date.slice(0, 4), 10);
    if (!birthYear) continue;
    const ordinanceType = ADVANCEMENT_AGES[nextYear - birthYear];
    if (!ordinanceType) continue;
    const legalName = wm.first_name ? `${wm.last_name}, ${wm.first_name}` : wm.last_name;
    if (tracked.has(`${legalName.trim().toLowerCase()}|${ordinanceType}`)) continue;
    stmts.push(db.prepare(
      'INSERT INTO ordinances (member_name, ordinance_type, status, updated_at) VALUES (?, ?, ?, ?)'
    ).bind(legalName, ordinanceType, 'Upcoming', nowIso));
    changes.push(`${legalName}: added (${ordinanceType})`);
    created++;
  }
  if (stmts.length > 0) await db.batch(stmts);
  return { ok: true, created, changes };
}

const RECOMMEND_TYPE_TO_INTERVIEW_TYPE: Record<string, string> = { Endowed: 'Endowed Temple Rec', Limited: 'Limited' };

/** When an active ward member's temple recommend expires within 2 months (or has
 * already expired), auto-creates an Unassigned interview entry of the matching
 * type (Endowed Temple Rec / Limited) so it surfaces on Adult Temple Interviews.
 * Skips current youth (ages 12-17) entirely — their recommend is tracked on their
 * Youth Interview row instead, via syncYouthInterviews. The "Link to Ward Member"
 * picker in the UI only offers youth types, so any temple-type row with a
 * ward_member_id set was created by this sync, never a bishopric member — safe to
 * keep fully in sync (date, and removal) rather than just create-once.
 *
 * If a bishopric member deletes the auto-created interview row, it stays deleted
 * on future resyncs (manual or automatic) as long as recommend_expires hasn't
 * changed — recommend_interview_synced_expires on ward_members remembers the
 * expiry date that was last synced into an interview row, so a bare deletion
 * doesn't get undone. It only comes back if the recommend date changes to a new
 * value that's within the time horizon above.
 *
 * A linked row doesn't store the date: the API shows the member's
 * ward_members.recommend_expires on it. Every resync also removes a linked row for anyone who no longer
 * belongs on the list: recommend renewed to a date beyond the 2-month horizon
 * (a fresh issuance is always 1-2 years out), recommend type/date cleared, the
 * member went inactive, or they're still in the youth program (youth age, or they
 * still have a Youth Interviews row — an 18-year-old stays there until it's deleted). */
export async function syncTempleRecommendInterviews(db: D1Database): Promise<JobResult> {
  const now = new Date();
  const cutoff = new Date(now); cutoff.setMonth(cutoff.getMonth() + 2);
  const nowIso = now.toISOString();

  // Unfiltered — needed so pass 1 below can also evaluate members who dropped out
  // of "active with a matching recommend" (went inactive, cleared their recommend
  // type, or blanked the date) and still own a stale linked interview row.
  const membersResult = await db.prepare(
    'SELECT id, first_name, last_name, active, birth_date, recommend_type, recommend_expires, recommend_interview_synced_expires FROM ward_members'
  ).all<{ id: number; first_name: string; last_name: string; active: number; birth_date: string | null; recommend_type: string | null; recommend_expires: string | null; recommend_interview_synced_expires: string | null }>();
  const membersById = new Map(membersResult.results.map(m => [m.id, m]));

  // Still in the youth program: of youth age, or still has a Youth Interviews row (an
  // 18-year-old stays there until the bishopric deletes that row).
  const youthRows = await db.prepare(
    "SELECT DISTINCT ward_member_id FROM interview_pipeline WHERE ward_member_id IS NOT NULL AND type_of_interview IN ('Youth 12-15', 'Youth 16-17')"
  ).all<{ ward_member_id: number }>();
  const hasYouthRow = new Set(youthRows.results.map(r => r.ward_member_id));
  const inYouthProgram = (wm: { id: number; birth_date: string | null }) =>
    hasYouthRow.has(wm.id) || (!!wm.birth_date && computeYouthAge(wm.birth_date, now) !== null);

  const existingResult = await db.prepare(
    "SELECT id, ward_member_id, type_of_interview, date_recommend_expires, with_stake FROM interview_pipeline WHERE ward_member_id IS NOT NULL AND type_of_interview IN ('Endowed Temple Rec', 'Limited')"
  ).all<{ id: number; ward_member_id: number; type_of_interview: string; date_recommend_expires: string | null; with_stake: number | null }>();
  const existingByKey = new Map(existingResult.results.map(r => [`${r.ward_member_id}|${r.type_of_interview}`, r]));

  const stmts: D1PreparedStatement[] = [];
  const changes: string[] = [];
  const nameOf = (id: number) => {
    const m = membersById.get(id);
    return m ? (m.first_name ? `${m.last_name}, ${m.first_name}` : m.last_name) : `member #${id}`;
  };
  let created = 0, removed = 0;

  // Pass 1: every existing linked row — keep it in sync, or remove it once its
  // owner no longer belongs on the list at all (inactive, recommend type/date
  // cleared, aged into youth) or is simply outside the time horizon.
  for (const row of existingResult.results) {
    const wm = membersById.get(row.ward_member_id);
    const isYouth = !!wm && inYouthProgram(wm);
    const interviewType = wm?.recommend_type ? RECOMMEND_TYPE_TO_INTERVIEW_TYPE[wm.recommend_type] : undefined;
    const validOwner = !!wm && !!wm.active && !isYouth && interviewType === row.type_of_interview && !!wm.recommend_expires;

    let withinHorizon = false;
    let expiresMonth = '';
    if (validOwner && wm!.recommend_expires) {
      expiresMonth = wm!.recommend_expires.slice(0, 7);
      // recommend_expires is month/year only (e.g. "2026-11") — recommends expire
      // at month's end, so compare against the last day of that month.
      const [y, mo] = expiresMonth.split('-').map(Number);
      withinHorizon = !!y && !!mo && new Date(y, mo, 0).getTime() <= cutoff.getTime();
    }

    // A row "with the stake" stays until the LCR sync clears that flag (the stake
    // activated the recommend), even though a newly issued recommend is outside the
    // horizon. Deleting it here made the LCR sync re-create it every day.
    if (!validOwner || (!withinHorizon && !row.with_stake)) {
      stmts.push(db.prepare('DELETE FROM interview_pipeline WHERE id = ?').bind(row.id));
      changes.push(`${nameOf(row.ward_member_id)}: removed (${row.type_of_interview}${validOwner ? `, recommend now expires ${expiresMonth}` : ''})`);
      removed++;
      if (validOwner) {
        stmts.push(db.prepare('UPDATE ward_members SET recommend_interview_synced_expires = ? WHERE id = ?').bind(expiresMonth, row.ward_member_id));
      }
      continue;
    }

    if ((wm!.recommend_interview_synced_expires || '') !== expiresMonth) {
      stmts.push(db.prepare('UPDATE ward_members SET recommend_interview_synced_expires = ? WHERE id = ?').bind(expiresMonth, wm!.id));
    }
  }

  // Pass 2: create rows for members who need one and don't already have a linked row.
  for (const wm of membersResult.results) {
    if (!wm.active || !wm.recommend_type || !wm.recommend_expires) continue;
    const interviewType = RECOMMEND_TYPE_TO_INTERVIEW_TYPE[wm.recommend_type];
    if (!interviewType) continue;
    if (inYouthProgram(wm)) continue;
    if (existingByKey.has(`${wm.id}|${interviewType}`)) continue; // already handled in pass 1

    const expiresMonth = wm.recommend_expires.slice(0, 7);
    // No linked row. If the recommend date hasn't changed since we last synced it,
    // this was deliberately deleted — leave it deleted.
    if ((wm.recommend_interview_synced_expires || '') === expiresMonth) continue;
    const [y, mo] = expiresMonth.split('-').map(Number);
    if (!y || !mo) continue;
    const expiry = new Date(y, mo, 0);
    if (expiry.getTime() > cutoff.getTime()) continue;
    const legalName = wm.first_name ? `${wm.last_name}, ${wm.first_name}` : wm.last_name;
    stmts.push(db.prepare(
      'INSERT INTO interview_pipeline (member, type_of_interview, status, assigned_to, ward_member_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(legalName, interviewType, 'Unassigned', '', wm.id, nowIso, nowIso));
    stmts.push(db.prepare('UPDATE ward_members SET recommend_interview_synced_expires = ? WHERE id = ?').bind(expiresMonth, wm.id));
    changes.push(`${legalName}: added (${interviewType}, expires ${expiresMonth})`);
    created++;
  }
  if (stmts.length > 0) await db.batch(stmts);
  return { ok: true, created, removed, changes };
}

/**
 * Bishopric meeting rotation: on upcoming meetings, an assignment made from a role takes
 * the name of whoever holds that role now. A vacant role keeps the last name.
 */
export async function syncBishopricRotationNames(db: D1Database, todayStr: string): Promise<JobResult> {
  const meetings = (await db.prepare(
    `SELECT id, date, opening_prayer, closing_prayer, handbook_training, opening_prayer_role, closing_prayer_role, handbook_training_role
     FROM bishopric_meetings WHERE substr(date, 1, 10) >= ?
       AND (opening_prayer_role IS NOT NULL OR closing_prayer_role IS NOT NULL OR handbook_training_role IS NOT NULL)`
  ).bind(todayStr).all<Record<string, string | number | null>>()).results;
  if (meetings.length === 0) return { ok: true, updated: 0 };
  const people: RotationPeople = {
    callings: (await db.prepare('SELECT calling, ward_member_id FROM member_callings').all<RotationPeople['callings'][number]>()).results,
    members: (await db.prepare('SELECT id, first_name, last_name, preferred_first_name, preferred_last_name, active FROM ward_members').all<RotationPeople['members'][number]>()).results,
    users: (await db.prepare("SELECT name, church_role FROM users WHERE church_role = 'High Councilor'").all<RotationPeople['users'][number]>()).results,
  };
  const now = new Date().toISOString();
  const stmts = [];
  const changes: string[] = [];
  for (const m of meetings) {
    for (const f of ROTATION_FIELDS) {
      const role = m[`${f}_role`] as string | null;
      if (!role) continue;
      const name = roleHolder(role, people);
      if (name && name !== m[f]) {
        stmts.push(db.prepare(`UPDATE bishopric_meetings SET ${f} = ?, updated_at = ?, updated_by = 'Rotation' WHERE id = ?`).bind(name, now, m.id));
        changes.push(`${String(m.date).slice(0, 10)} ${f.replace(/_/g, ' ')}: ${m[f] || '(blank)'} → ${name}`);
      }
    }
  }
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return { ok: true, updated: stmts.length, changes };
}

/**
 * Fills Youth Interviews' Next / Last interview from Bishop and Counselor calendar
 * appointments that name the youth (see shared/youthScheduleSync.ts). Runs daily, so
 * a past appointment turns into Last interview, and after any calendar change.
 */
export async function syncYouthInterviewsFromSchedule(db: D1Database): Promise<JobResult> {
  const { date: today } = localNow(await getAppTimeZone(db));
  const [rows, members, entries] = await Promise.all([
    db.prepare(
      "SELECT id, member, ward_member_id, last_interview_datetime, next_interview_date FROM interview_pipeline WHERE type_of_interview IN ('Youth 12-15', 'Youth 16-17') AND ward_member_id IS NOT NULL"
    ).all<{ id: number; member: string; ward_member_id: number; last_interview_datetime: string | null; next_interview_date: string | null }>(),
    db.prepare(
      "SELECT id, first_name, last_name, preferred_first_name, preferred_last_name FROM ward_members WHERE id IN (SELECT ward_member_id FROM interview_pipeline WHERE type_of_interview IN ('Youth 12-15', 'Youth 16-17'))"
    ).all<YouthNameFields & { id: number }>(),
    // A year back covers the 6-month cadence with room to spare.
    db.prepare(
      "SELECT substr(date, 1, 10) AS date, title, kind, ward_member_id FROM schedule_entries WHERE substr(date, 1, 10) >= date(?, '-12 months')"
    ).bind(today).all<{ date: string; title: string; kind: string | null; ward_member_id: number | null }>(),
  ]);
  const byId = new Map(members.results.map(m => [m.id, m]));
  const updates = planYouthScheduleSync(rows.results, byId, entries.results, today);
  if (updates.length === 0) return { ok: true, updated: 0 };
  const now = new Date().toISOString();
  const names = new Map(rows.results.map(r => [r.id, r.member]));
  const changes: string[] = [];
  // A new Last interview date means the interview happened: note it for the Dashboard's week summary.
  const lastBefore = new Map(rows.results.map(r => [r.id, r.last_interview_datetime || '']));
  const activity: ActivityRow[] = updates.filter(u => u.last_interview_datetime).map(u => ({
    table_name: 'interview-pipeline', record_id: u.id, label: names.get(u.id) || '', detail: 'Youth interview',
    field: 'last_interview_datetime', old_value: lastBefore.get(u.id) || '', new_value: u.last_interview_datetime!, changed_at: now, changed_by: 'Calendar',
  }));
  await db.batch(updates.map(u => {
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (u.last_interview_datetime !== undefined) { sets.push('last_interview_datetime = ?'); vals.push(u.last_interview_datetime); }
    if (u.next_interview_date !== undefined) { sets.push('next_interview_date = ?'); vals.push(u.next_interview_date); }
    changes.push(`${names.get(u.id)}: ${[
      u.last_interview_datetime !== undefined ? `last interview ${u.last_interview_datetime || '—'}` : '',
      u.next_interview_date !== undefined ? `next interview ${u.next_interview_date || '—'}` : '',
    ].filter(Boolean).join(', ')}`);
    return db.prepare(`UPDATE interview_pipeline SET ${sets.join(', ')}, updated_at = ?, updated_by = 'Calendar' WHERE id = ?`).bind(...vals, now, u.id);
  }));
  if (activity.length) {
    await db.batch(activity.map(a => db.prepare(
      'INSERT INTO activity_log (table_name, record_id, label, detail, field, old_value, new_value, changed_at, changed_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(a.table_name, a.record_id, a.label, a.detail, a.field, a.old_value, a.new_value, a.changed_at, a.changed_by)));
  }
  return { ok: true, updated: updates.length, changes };
}

export async function runDailyJobs(db: D1Database): Promise<Record<string, JobResult>> {
  const todayStr = new Date().toISOString().slice(0, 10);
  const results: Record<string, JobResult> = {};

  try { results.syncConduct = await syncConduct(db, todayStr); }
  catch (e) { results.syncConduct = { ok: false, error: e instanceof Error ? e.message : String(e) }; }

  try { results.syncPresiding = await syncPresiding(db, todayStr); }
  catch (e) { results.syncPresiding = { ok: false, error: e instanceof Error ? e.message : String(e) }; }

  try { results.syncBishopricRotation = await syncBishopricRotationNames(db, todayStr); }
  catch (e) { results.syncBishopricRotation = { ok: false, error: e instanceof Error ? e.message : String(e) }; }

  try { results.cleanupSessions = await cleanupSessions(db); }
  catch (e) { results.cleanupSessions = { ok: false, error: e instanceof Error ? e.message : String(e) }; }

  try { results.cleanupLoginAttempts = await cleanupLoginAttempts(db); }
  catch (e) { results.cleanupLoginAttempts = { ok: false, error: e instanceof Error ? e.message : String(e) }; }

  try { results.cleanupPresence = await cleanupPresence(db); }
  catch (e) { results.cleanupPresence = { ok: false, error: e instanceof Error ? e.message : String(e) }; }

  try { results.syncYouthInterviews = await syncYouthInterviews(db); }
  catch (e) { results.syncYouthInterviews = { ok: false, error: e instanceof Error ? e.message : String(e) }; }

  try { results.syncYouthInterviewsFromSchedule = await syncYouthInterviewsFromSchedule(db); }
  catch (e) { results.syncYouthInterviewsFromSchedule = { ok: false, error: e instanceof Error ? e.message : String(e) }; }

  try { results.syncSettingApartInterviews = await syncSettingApartInterviews(db); }
  catch (e) { results.syncSettingApartInterviews = { ok: false, error: e instanceof Error ? e.message : String(e) }; }

  try { results.syncCallingInterviews = await syncCallingInterviews(db); }
  catch (e) { results.syncCallingInterviews = { ok: false, error: e instanceof Error ? e.message : String(e) }; }

  try { results.syncOrdinanceCandidates = await syncOrdinanceCandidates(db); }
  catch (e) { results.syncOrdinanceCandidates = { ok: false, error: e instanceof Error ? e.message : String(e) }; }

  try { results.syncTempleRecommendInterviews = await syncTempleRecommendInterviews(db); }
  catch (e) { results.syncTempleRecommendInterviews = { ok: false, error: e instanceof Error ? e.message : String(e) }; }


  return results;
}
