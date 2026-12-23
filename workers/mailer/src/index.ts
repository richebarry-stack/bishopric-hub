import {
  computeActionItems, buildNameIndex,
  type ActionItem, type ActionItemSources, type NameIndexMember,
  type TaskRow, type CallingRow, type InterviewRow, type RotatingRow, type BabyRow, type WcMeetingRow,
  type OrdinanceRow, type WelfareRow, type InterviewBookingRow,
} from '../../../shared/actionItems';
import { agedOutMemberIds } from '../../../shared/youth';
import { VERSION_HISTORY, versionDateIso } from '../../../shared/versionHistory';

export interface Env {
  DB: D1Database;
  EMAIL: SendEmail;
  HUB_BASE_URL: string;
  FROM_ADDRESS: string;
  FROM_NAME: string;
  MAILER_MODE: string; // 'seed' | 'live'
}

const DEFAULT_TIME_ZONE = 'America/Denver';
const DEFAULT_WEEKLY_SCHEDULE: WeeklySchedule = { weekday: 'Sat', hour: 8 };
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface WeeklySchedule {
  weekday: string; // 'Sun'..'Sat', matches Intl's `weekday: 'short'` output
  hour: number;    // 0-23, local to the ward's configured time zone
}

async function getWeeklySchedule(db: D1Database): Promise<WeeklySchedule> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = 'mailer_weekly_schedule'").first<{ value: string }>();
  if (!row?.value) return DEFAULT_WEEKLY_SCHEDULE;
  try {
    const parsed = JSON.parse(row.value) as Partial<WeeklySchedule>;
    if (WEEKDAYS.includes(parsed.weekday || '') && typeof parsed.hour === 'number' && parsed.hour >= 0 && parsed.hour <= 23) {
      return { weekday: parsed.weekday as string, hour: parsed.hour };
    }
  } catch {
    // fall through to default
  }
  return DEFAULT_WEEKLY_SCHEDULE;
}

interface UserRow {
  id: number;
  name: string;
  email: string;
  hub: string;
  church_role: string;
}

async function getTimeZone(db: D1Database): Promise<string> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = 'app_timezone'").first<{ value: string }>();
  return row?.value || DEFAULT_TIME_ZONE;
}

async function getRecipients(db: D1Database): Promise<UserRow[]> {
  const { results } = await db.prepare(
    `SELECT id, name, email, hub, church_role
     FROM users
     WHERE hub IN ('bh', 'both', 'wc') AND role <> 'guest' AND email_notifications = 1`
  ).all<UserRow>();
  return results;
}

/** Bishopric Hub admins who get the weekly hub-updates email (hub defaults to 'both'). */
async function getUpdateRecipients(db: D1Database): Promise<UserRow[]> {
  const { results } = await db.prepare(
    `SELECT id, name, email, hub, church_role
     FROM users
     WHERE (hub IS NULL OR hub IN ('bh', 'both')) AND role = 'admin' AND email_notifications = 1`
  ).all<UserRow>();
  return results;
}

/** What the last hub-updates email covered: the newest date it included, and that date's items. */
interface UpdatesSent { through: string; items: string[] }
const UPDATES_SENT_KEY = 'mailer_updates_sent';

/**
 * Version History items not yet emailed. The first time, that's the last 7 days.
 * Items on the last email's newest date that weren't in it (added later that day) count as new.
 */
function unsentUpdates(sent: UpdatesSent | null, todayIso: string): { date: string; iso: string; items: string[] }[] {
  const cutoff = sent?.through || addDays(todayIso, -7);
  const already = new Set(sent?.items || []);
  const out: { date: string; iso: string; items: string[] }[] = [];
  for (const entry of VERSION_HISTORY) {
    const iso = versionDateIso(entry.date);
    if (!iso || iso > todayIso || iso < cutoff) continue;
    const items = entry.items.filter(i => iso > cutoff || (sent ? !already.has(i) : true));
    if (items.length > 0) out.push({ date: entry.date, iso, items });
  }
  return out;
}

async function sendUpdatesMail(env: Env, user: UserRow, updates: { date: string; items: string[] }[]): Promise<void> {
  const count = updates.reduce((n, u) => n + u.items.length, 0);
  const subject = `Bishopric Hub updates this week (${count} change${count === 1 ? '' : 's'})`;
  const helpUrl = `${env.HUB_BASE_URL}/help`;
  const text = `Here's what changed in Bishopric Hub since the last update email:\n\n` +
    updates.map(u => `${u.date}:\n` + u.items.map(i => `- ${i}`).join('\n')).join('\n\n') +
    `\n\nThe full Version History is on the Help page: ${helpUrl}`;
  const html = `<p>Here's what changed in Bishopric Hub since the last update email:</p>` +
    updates.map(u => `<h3>${escapeHtml(u.date)}</h3><ul>${u.items.map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`).join('') +
    `<p>The full Version History is on the <a href="${helpUrl}">Help page</a>.</p>`;
  await sendMail(env, user, subject, text, html, { 'List-Unsubscribe': `<${env.HUB_BASE_URL}/email-notifications>` });
}

async function getSources(db: D1Database, todayIso: string): Promise<ActionItemSources> {
  const [tasks, callings, interviews, rotating, babies, wcMeetings, ordinances, welfare, interviewBookings] = await Promise.all([
    db.prepare('SELECT id, task, assigned_to, due_date, done, share_with FROM tasks').all<TaskRow>(),
    db.prepare('SELECT id, calling, member, status, assigned_to, type, release_recorded, sustain_recorded, set_apart_recorded FROM calling_pipeline').all<CallingRow>(),
    db.prepare('SELECT id, member, setup_assigned_to, setup_status, status, type_of_interview, ward_member_id FROM interview_pipeline').all<InterviewRow>(),
    db.prepare('SELECT id, month, plan_conduct, primary_message FROM rotating_assignments').all<RotatingRow>(),
    db.prepare('SELECT id, name, status, church_record_created FROM babies').all<BabyRow>(),
    db.prepare('SELECT id, date, opening_prayer, spiritual_thought, closing_prayer FROM wc_meetings WHERE date >= ?').bind(todayIso).all<WcMeetingRow>(),
    db.prepare("SELECT id, member_name, ordinance_type, status FROM ordinances WHERE status = 'Completed'").all<OrdinanceRow>(),
    db.prepare("SELECT id, member_name, status, next_follow_up FROM welfare_cases WHERE status <> 'Closed'").all<WelfareRow>(),
    db.prepare('SELECT id, calendar, date, start_time, reserved_by, reserved_purpose, reserved_at FROM interview_slots WHERE reserved_by IS NOT NULL AND substr(date, 1, 10) >= ?').bind(todayIso).all<InterviewBookingRow>(),
  ]);
  const { results: roster } = await db.prepare('SELECT id, active, birth_date FROM ward_members').all<{ id: number; active: number; birth_date: string | null }>();
  return {
    agedOutMemberIds: agedOutMemberIds(roster),
    tasks: tasks.results, callings: callings.results, interviews: interviews.results,
    rotating: rotating.results, babies: babies.results,
    wcMeetings: wcMeetings.results, todayIso,
    ordinances: ordinances.results, welfare: welfare.results, interviewBookings: interviewBookings.results,
  };
}

async function getWardMemberNameIndex(db: D1Database): Promise<Map<string, NameIndexMember>> {
  const { results } = await db.prepare(
    'SELECT first_name, last_name, preferred_first_name, preferred_last_name FROM ward_members WHERE active = 1'
  ).all<NameIndexMember>();
  return buildNameIndex(results);
}

function permissionsFor(user: UserRow) {
  const isBishopric = user.hub === 'bh' || user.hub === 'both';
  const isWc = isBishopric || user.hub === 'wc';
  const isYc = user.hub === 'yc';
  return {
    canBishopric: isBishopric,
    canWc: isWc,
    canYc: isYc,
    isClerk: isBishopric && /clerk/i.test(user.church_role || ''),
    churchRole: user.church_role || '',
  };
}

// Ward Council-only users can only see tasks shared with Ward Council (the API
// filters the same way), so they're only emailed about those.
function sourcesFor(user: UserRow, sources: ActionItemSources): ActionItemSources {
  if (user.hub !== 'wc') return sources;
  return { ...sources, tasks: sources.tasks.filter(t => (t.share_with || '').includes('Ward Council')) };
}

function hubName(user: UserRow): string {
  return user.hub === 'wc' ? 'Ward Council Hub' : 'Bishopric Hub';
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function itemLine(item: ActionItem, baseUrl: string): { text: string; html: string } {
  const bits = [item.label];
  if (item.detail) bits.push(`(${item.detail})`);
  if (item.date) bits.push(`— ${item.date.slice(0, 10)}`);
  const text = `${bits.join(' ')}\n  ${baseUrl}${item.link}`;
  const html = `<li><strong>${escapeHtml(item.label)}</strong>` +
    (item.detail ? ` <span style="color:#666">(${escapeHtml(item.detail)})</span>` : '') +
    (item.date ? ` <span style="color:#666">— ${escapeHtml(item.date.slice(0, 10))}</span>` : '') +
    ` — <a href="${baseUrl}${item.link}">${escapeHtml(item.source)}</a></li>`;
  return { text, html };
}

// Appended to every email so recipients know not to hit "reply" on an unmonitored
// mailbox, and always have a link back into the site.
function footer(baseUrl: string, hub: string): { text: string; html: string } {
  return {
    text: `\n\n---\nOpen ${hub}: ${baseUrl}\nThis mailbox is not monitored — please don't reply to this email.`,
    html: `<hr style="margin-top:24px;border:none;border-top:1px solid #ddd">` +
      `<p style="color:#888;font-size:12px">` +
      `<a href="${baseUrl}">Open ${hub}</a><br>` +
      `This mailbox is not monitored — please don't reply to this email.</p>`,
  };
}

async function sendMail(env: Env, user: UserRow, subject: string, text: string, html: string, headers?: Record<string, string>): Promise<void> {
  const f = footer(env.HUB_BASE_URL, hubName(user));
  await env.EMAIL.send({
    from: { email: env.FROM_ADDRESS, name: env.FROM_NAME },
    to: user.email,
    subject,
    text: text + f.text,
    html: `<div style="font-family:sans-serif">${html}${f.html}</div>`,
    ...(headers ? { headers } : {}),
  });
}

async function sendNewItemsMail(env: Env, user: UserRow, items: ActionItem[]): Promise<void> {
  const subject = items.length === 1 ? `New assignment: ${items[0].label}` : `${items.length} new assignments`;
  const lines = items.map(i => itemLine(i, env.HUB_BASE_URL));
  const hub = hubName(user);
  const text = `You have ${items.length === 1 ? 'a new assignment' : 'new assignments'} in ${hub}:\n\n` +
    lines.map(l => l.text).join('\n\n');
  const html = `<p>You have ${items.length === 1 ? 'a new assignment' : 'new assignments'} in ${hub}:</p><ul>` +
    lines.map(l => l.html).join('') + '</ul>';
  await sendMail(env, user, subject, text, html);
}

async function sendWeeklyMail(env: Env, user: UserRow, items: ActionItem[], dateLabel: string, nextMeetingDate: string): Promise<void> {
  // Only Action Items with a due date carry a date at all — Calling Pipeline, Interview
  // Setup, Clerk, and Bishopric Assignment items don't tie to one particular Sunday, so
  // they can't be "this week's" reminder either way.
  // Ward Council meetings aren't always on Sunday, so their assignments (prayers,
  // spiritual thought) get the reminder whenever the meeting is in the coming week.
  const weekEnd = addDays(nextMeetingDate, 6);
  const isWcMeetingSoon = (i: ActionItem) =>
    i.source === 'Ward Council Meeting' && !!i.date && i.date.slice(0, 10) <= weekEnd;
  const upcoming = items.filter(i => (i.date && i.date.slice(0, 10) === nextMeetingDate) || isWcMeetingSoon(i));
  const onlySunday = upcoming.every(i => i.date?.slice(0, 10) === nextMeetingDate);
  const meetingDateLabel = formatIsoDateLabel(nextMeetingDate);
  const reminderHeading = onlySunday ? `this Sunday, ${meetingDateLabel}` : 'coming up this week';

  const bySource = new Map<string, ActionItem[]>();
  for (const item of items) {
    const list = bySource.get(item.source) || [];
    list.push(item);
    bySource.set(item.source, list);
  }
  const textSections: string[] = [];
  const htmlSections: string[] = [];
  for (const [source, list] of bySource) {
    const lines = list.map(i => itemLine(i, env.HUB_BASE_URL));
    textSections.push(`${source}:\n` + lines.map(l => `- ${l.text}`).join('\n'));
    htmlSections.push(`<h3>${escapeHtml(source)}</h3><ul>${lines.map(l => l.html).join('')}</ul>`);
  }

  let reminderText = '';
  let reminderHtml = '';
  if (upcoming.length > 0) {
    const lines = upcoming.map(i => itemLine(i, env.HUB_BASE_URL));
    reminderText = `⚠ Reminder — ${reminderHeading}:\n` + lines.map(l => `- ${l.text}`).join('\n') + '\n\n';
    reminderHtml = `<p style="background:#fff8e1;border:1px solid #f0d878;border-radius:6px;padding:10px 14px">` +
      `<strong>⚠ Reminder — ${escapeHtml(reminderHeading)}:</strong><ul>${lines.map(l => l.html).join('')}</ul></p>`;
  }

  const subject = upcoming.length > 0
    ? `Your assignments — reminder for ${reminderHeading}`
    : `Your assignments — ${dateLabel}`;
  const hub = hubName(user);
  const text = `${reminderText}Here's everything currently assigned to you in ${hub}:\n\n${textSections.join('\n\n')}`;
  const html = `${reminderHtml}<p>Here's everything currently assigned to you in ${hub}:</p>${htmlSections.join('')}`;
  // Not RFC 8058 one-click (the page requires login to toggle the setting), so we
  // only send List-Unsubscribe as a link, not List-Unsubscribe-Post.
  await sendMail(env, user, subject, text, html, {
    'List-Unsubscribe': `<${env.HUB_BASE_URL}${user.hub === 'wc' ? '/my-actions' : '/email-notifications'}>`,
  });
}

// Next Sunday's calendar date (or today, if today is already Sunday) in `tz` —
// sacrament meeting is always Sunday, so this is "the next meeting."
function upcomingSunday(tz: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  }).formatToParts(new Date());
  const y = Number(parts.find(p => p.type === 'year')!.value);
  const m = Number(parts.find(p => p.type === 'month')!.value);
  const d = Number(parts.find(p => p.type === 'day')!.value);
  const weekday = parts.find(p => p.type === 'weekday')!.value;
  const add = (7 - WEEKDAYS.indexOf(weekday)) % 7;
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + add);
  return dt.toISOString().slice(0, 10);
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Formats a plain YYYY-MM-DD (as stored on ActionItem.date) as "Sun, Aug 9" — no time-zone
// conversion needed since it's already a calendar date, not an instant.
function formatIsoDateLabel(isoDate: string): string {
  const d = new Date(isoDate + 'T12:00:00Z');
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(d);
}

// True at most once per matching weekday+hour in `tz` — the caller also checks a 24h
// guard against the last recorded 'weekly' run, so a restart mid-hour can't double-send.
function isWeeklySendWindow(tz: string, schedule: WeeklySchedule): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, weekday: 'short', hour: '2-digit', hour12: false,
  }).formatToParts(new Date());
  const weekday = parts.find(p => p.type === 'weekday')?.value;
  const hour = parts.find(p => p.type === 'hour')?.value;
  return weekday === schedule.weekday && Number(hour) === schedule.hour;
}

function localDateLabel(tz: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date());
}

async function recordRun(db: D1Database, kind: 'new-items' | 'weekly' | 'seed' | 'updates' | 'wc-reminder' | 'messages', emailsSent: number, itemsNotified: number, errors: { recipient: string; error: string }[]): Promise<void> {
  await db.prepare(
    'INSERT INTO mailer_runs (ran_at, kind, emails_sent, items_notified, errors) VALUES (?, ?, ?, ?, ?)'
  ).bind(new Date().toISOString(), kind, emailsSent, itemsNotified, errors.length > 0 ? JSON.stringify(errors) : null).run();
  // Keep the table small — same pruning pattern as lcr-sync-runs/clear-archived.
  await db.prepare(
    'DELETE FROM mailer_runs WHERE id NOT IN (SELECT id FROM mailer_runs ORDER BY id DESC LIMIT 100)'
  ).run();
}

export default {
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(run(env));
  },
} satisfies ExportedHandler<Env>;

async function run(env: Env): Promise<void> {
  const db = env.DB;
  const live = env.MAILER_MODE === 'live';
  const [tz, weeklySchedule] = await Promise.all([getTimeZone(db), getWeeklySchedule(db)]);
  const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

  const [recipients, sources, nameIndex, allNotified] = await Promise.all([
    getRecipients(db),
    getSources(db, todayIso),
    getWardMemberNameIndex(db),
    db.prepare('SELECT user_id, item_id FROM action_item_notifications').all<{ user_id: number; item_id: string }>(),
  ]);
  // One query for every recipient's ledger, grouped in memory, instead of one
  // round trip per recipient — keeps this well under the per-invocation CPU budget.
  const notifiedByUser = new Map<number, string[]>();
  for (const row of allNotified.results) {
    const list = notifiedByUser.get(row.user_id) || [];
    list.push(row.item_id);
    notifiedByUser.set(row.user_id, list);
  }

  const currentMonthAbbr = new Date().toLocaleDateString('en-US', { month: 'short' }).toLowerCase();

  const newItemErrors: { recipient: string; error: string }[] = [];
  let newEmailsSent = 0;
  let newItemsNotified = 0;

  const perUserItems = new Map<number, ActionItem[]>();

  for (const user of recipients) {
    const permissions = permissionsFor(user);
    const items = computeActionItems(user.name, permissions, sourcesFor(user, sources), nameIndex, currentMonthAbbr);
    perUserItems.set(user.id, items);

    const existingIds = notifiedByUser.get(user.id) || [];
    const alreadyNotified = new Set(existingIds);
    const currentIds = new Set(items.map(i => i.id));

    const freshItems = items.filter(i => !alreadyNotified.has(i.id));

    if (freshItems.length > 0) {
      // Only record an item as notified once it's actually been sent (or in seed mode,
      // where nothing is sent at all) — a failed send must stay unnotified so the next
      // run retries it, instead of silently giving up after one bad attempt.
      let sendFailed = false;
      if (live && user.email) {
        try {
          await sendNewItemsMail(env, user, freshItems);
          newEmailsSent++;
        } catch (err) {
          sendFailed = true;
          newItemErrors.push({ recipient: user.name, error: err instanceof Error ? err.message : String(err) });
        }
      }
      if (!sendFailed) {
        const now = new Date().toISOString();
        const stmts = freshItems.map(i =>
          db.prepare('INSERT OR IGNORE INTO action_item_notifications (user_id, item_id, sent_at) VALUES (?, ?, ?)')
            .bind(user.id, i.id, now)
        );
        await db.batch(stmts);
        newItemsNotified += freshItems.length;
      }
    }

    // Prune ledger rows for items no longer open, so a re-assigned item can notify again.
    const staleIds = existingIds.filter(id => !currentIds.has(id));
    if (staleIds.length > 0) {
      await db.batch(staleIds.map(id =>
        db.prepare('DELETE FROM action_item_notifications WHERE user_id = ? AND item_id = ?').bind(user.id, id)
      ));
    }
  }

  if (newEmailsSent > 0 || newItemErrors.length > 0) {
    await recordRun(db, 'new-items', newEmailsSent, newItemsNotified, newItemErrors);
  } else if (!live) {
    // Seed mode never emails, so without this the Automation page can't tell "the cron
    // hasn't run yet" from "it's running and correctly sending nothing." Record the
    // current backlog size once — checked against total open items, not just this run's
    // fresh ones, so it still fires on the first run after this code ships even if an
    // earlier (pre-this-code) run already seeded the ledger with nothing left "fresh."
    const totalOpenItems = [...perUserItems.values()].reduce((n, items) => n + items.length, 0);
    if (totalOpenItems > 0) {
      const seeded = await db.prepare("SELECT id FROM mailer_runs WHERE kind = 'seed' LIMIT 1").first();
      if (!seeded) await recordRun(db, 'seed', 0, totalOpenItems, []);
    }
  }

  // Weekly digest — everything currently open, sent once per the admin-configured
  // weekday+hour (defaults to Saturday 08:00, local to the ward's time zone).
  if (isWeeklySendWindow(tz, weeklySchedule)) {
    const lastWeekly = await db.prepare(
      "SELECT ran_at FROM mailer_runs WHERE kind = 'weekly' ORDER BY id DESC LIMIT 1"
    ).first<{ ran_at: string }>();
    const alreadySentToday = lastWeekly && (Date.now() - new Date(lastWeekly.ran_at).getTime()) < 24 * 60 * 60 * 1000;

    if (!alreadySentToday) {
      const dateLabel = localDateLabel(tz);
      const nextMeetingDate = upcomingSunday(tz);
      const weeklyErrors: { recipient: string; error: string }[] = [];
      let weeklyEmailsSent = 0;

      for (const user of recipients) {
        const items = perUserItems.get(user.id) || [];
        if (items.length === 0 || !live || !user.email) continue;
        try {
          await sendWeeklyMail(env, user, items, dateLabel, nextMeetingDate);
          weeklyEmailsSent++;
        } catch (err) {
          weeklyErrors.push({ recipient: user.name, error: err instanceof Error ? err.message : String(err) });
        }
      }

      await recordRun(db, 'weekly', weeklyEmailsSent, 0, weeklyErrors);
    }

    await sendHubUpdates(env, todayIso, live);
  }

  await sendWcReminders(env, tz, todayIso, recipients, perUserItems, live);
  await sendMessageAlerts(env, live);
}

// New private messages (functions/api/_lib/messaging.ts): each run, everyone with a message
// they haven't read or been emailed about yet gets one short email naming who wrote and
// linking to the conversation. The message itself stays in the hub, never in the email.
// emailed_through on conversation_members makes sure each message is emailed about once;
// in seed mode it's recorded without sending.
interface MessageAlertRow {
  conversation_id: number; user_id: number; name: string; email: string; hub: string; church_role: string;
  newest: string; senders: string;
}

export async function sendMessageAlerts(env: Env, live: boolean): Promise<void> {
  const db = env.DB;
  const { results } = await db.prepare(
    `SELECT cm.conversation_id, cm.user_id, u.name, u.email, u.hub, u.church_role,
       MAX(m.created_at) AS newest,
       GROUP_CONCAT(DISTINCT COALESCE(s.name, m.author_name)) AS senders
     FROM conversation_members cm
     JOIN users u ON u.id = cm.user_id
     JOIN messages m ON m.conversation_id = cm.conversation_id
     LEFT JOIN users s ON s.id = m.user_id
     WHERE m.user_id <> cm.user_id AND m.created_at > cm.emailed_through AND m.created_at > cm.last_read_at
       AND u.role <> 'guest' AND u.email_notifications = 1
     GROUP BY cm.conversation_id, cm.user_id`
  ).all<MessageAlertRow>();
  if (results.length === 0) return;

  const byUser = new Map<number, MessageAlertRow[]>();
  for (const r of results) byUser.set(r.user_id, [...(byUser.get(r.user_id) || []), r]);

  const errors: { recipient: string; error: string }[] = [];
  let sent = 0;
  for (const rows of byUser.values()) {
    const user: UserRow = { id: rows[0].user_id, name: rows[0].name, email: rows[0].email, hub: rows[0].hub, church_role: rows[0].church_role };
    if (live && user.email) {
      try {
        await sendMessageAlertMail(env, user, rows);
        sent++;
      } catch (err) {
        errors.push({ recipient: user.name, error: err instanceof Error ? err.message : String(err) });
        continue; // not recorded, so the next run tries again
      }
    }
    await db.batch(rows.map(r =>
      db.prepare('UPDATE conversation_members SET emailed_through = ? WHERE conversation_id = ? AND user_id = ? AND emailed_through < ?')
        .bind(r.newest, r.conversation_id, r.user_id, r.newest)
    ));
  }
  if (sent > 0 || errors.length > 0) await recordRun(db, 'messages', sent, results.length, errors);
}

async function sendMessageAlertMail(env: Env, user: UserRow, rows: MessageAlertRow[]): Promise<void> {
  const senders = [...new Set(rows.flatMap(r => (r.senders || '').split(',').map(s => s.trim()).filter(Boolean)))];
  const who = senders.length === 1 ? senders[0] : senders.length === 2 ? `${senders[0]} and ${senders[1]}` : `${senders.length} people`;
  const subject = `New private message${rows.length === 1 ? '' : 's'} from ${who}`;
  const lines = rows.map(r => {
    const link = `${env.HUB_BASE_URL}/messages?c=${r.conversation_id}`;
    // Only who wrote: the subject and text could name members, so they stay in the hub.
    const label = `From ${r.senders.split(',').map(s => s.trim()).join(', ')}`;
    return { text: `- ${label}\n  ${link}`, html: `<li><a href="${link}">${escapeHtml(label)}</a></li>` };
  });
  const text = `You have ${rows.length === 1 ? 'a new private message' : 'new private messages'} in ${hubName(user)}. ` +
    `Open the hub to read and reply:\n\n${lines.map(l => l.text).join('\n')}`;
  const html = `<p>You have ${rows.length === 1 ? 'a new private message' : 'new private messages'} in ${escapeHtml(hubName(user))}. ` +
    `Open the hub to read and reply:</p><ul>${lines.map(l => l.html).join('')}</ul>`;
  await sendMail(env, user, subject, text, html, { 'List-Unsubscribe': `<${env.HUB_BASE_URL}/email-notifications>` });
}

// Hub suggestion #48: on the Saturday before a Ward Council meeting, everyone with an
// opening prayer, spiritual thought or closing prayer gets a short email of its own so
// they can prepare. Sent from 8 AM (ward time) on Saturday for meetings in the coming
// week; a ledger in ui_settings makes sure each person hears about each part once.
const WC_REMINDER_HOUR = 8;
const WC_REMINDERS_SENT_KEY = 'mailer_wc_reminders_sent';

function localWeekdayHour(tz: string): { weekday: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, weekday: 'short', hour: '2-digit', hour12: false,
  }).formatToParts(new Date());
  return {
    weekday: parts.find(p => p.type === 'weekday')?.value || '',
    hour: Number(parts.find(p => p.type === 'hour')?.value) % 24,
  };
}

async function sendWcReminders(
  env: Env, tz: string, todayIso: string, recipients: UserRow[], perUserItems: Map<number, ActionItem[]>, live: boolean,
): Promise<void> {
  const { weekday, hour } = localWeekdayHour(tz);
  if (!live || weekday !== 'Sat' || hour < WC_REMINDER_HOUR) return;
  const db = env.DB;
  const weekEnd = addDays(todayIso, 7);

  const row = await db.prepare('SELECT value FROM ui_settings WHERE key = ?').bind(WC_REMINDERS_SENT_KEY).first<{ value: string }>();
  let ledger: { date: string; keys: string[] } = { date: todayIso, keys: [] };
  try {
    const parsed = row?.value ? JSON.parse(row.value) as { date: string; keys: string[] } : null;
    if (parsed?.date === todayIso && Array.isArray(parsed.keys)) ledger = parsed;
  } catch { /* start fresh */ }
  const sent = new Set(ledger.keys);

  const errors: { recipient: string; error: string }[] = [];
  let emailsSent = 0;
  let itemsNotified = 0;
  for (const user of recipients) {
    if (!user.email) continue;
    const due = (perUserItems.get(user.id) || []).filter(i =>
      i.source === 'Ward Council Meeting' && !!i.date
      && i.date.slice(0, 10) > todayIso && i.date.slice(0, 10) <= weekEnd
      && !sent.has(`${user.id}:${i.id}`));
    if (due.length === 0) continue;
    try {
      await sendWcReminderMail(env, user, due);
      emailsSent++;
      itemsNotified += due.length;
      for (const i of due) sent.add(`${user.id}:${i.id}`);
    } catch (err) {
      errors.push({ recipient: user.name, error: err instanceof Error ? err.message : String(err) });
    }
  }
  if (emailsSent === 0 && errors.length === 0) return;

  await db.prepare(
    'INSERT INTO ui_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  ).bind(WC_REMINDERS_SENT_KEY, JSON.stringify({ date: todayIso, keys: [...sent] }), new Date().toISOString()).run();
  await recordRun(db, 'wc-reminder', emailsSent, itemsNotified, errors);
}

async function sendWcReminderMail(env: Env, user: UserRow, items: ActionItem[]): Promise<void> {
  // Item labels look like "Opening prayer — Ward Council meeting".
  const part = (i: ActionItem) => i.label.replace(/\s*—\s*Ward Council meeting$/, '').toLowerCase();
  const describe = (i: ActionItem) => `the ${part(i)} at Ward Council on ${formatIsoDateLabel(i.date!.slice(0, 10))}`;
  const subject = items.length === 1
    ? `Reminder: you have ${describe(items[0])}`
    : `Reminder: your Ward Council assignments this week`;
  const link = `${env.HUB_BASE_URL}/wc-meetings`;
  const text = `This is a reminder so you can prepare:\n\n` +
    items.map(i => `- You have ${describe(i)}.`).join('\n') +
    `\n\nSee the Ward Council meetings schedule: ${link}`;
  const html = `<p>This is a reminder so you can prepare:</p><ul>` +
    items.map(i => `<li>You have <strong>${escapeHtml(describe(i))}</strong>.</li>`).join('') +
    `</ul><p>See the <a href="${link}">Ward Council meetings schedule</a>.</p>`;
  await sendMail(env, user, subject, text, html, {
    'List-Unsubscribe': `<${env.HUB_BASE_URL}${user.hub === 'wc' ? '/my-actions' : '/email-notifications'}>`,
  });
}

/** Weekly email to Bishopric Hub admins listing new Version History items. Skipped when there are none. */
async function sendHubUpdates(env: Env, todayIso: string, live: boolean): Promise<void> {
  const db = env.DB;
  const lastRun = await db.prepare(
    "SELECT ran_at FROM mailer_runs WHERE kind = 'updates' ORDER BY id DESC LIMIT 1"
  ).first<{ ran_at: string }>();
  if (lastRun && (Date.now() - new Date(lastRun.ran_at).getTime()) < 24 * 60 * 60 * 1000) return;

  const row = await db.prepare('SELECT value FROM ui_settings WHERE key = ?').bind(UPDATES_SENT_KEY).first<{ value: string }>();
  let sent: UpdatesSent | null;
  try { sent = row?.value ? JSON.parse(row.value) as UpdatesSent : null; } catch { sent = null; }

  const updates = unsentUpdates(sent, todayIso);
  if (updates.length === 0) return;

  const recipients = await getUpdateRecipients(db);
  const errors: { recipient: string; error: string }[] = [];
  let emailsSent = 0;
  if (live) {
    for (const user of recipients) {
      if (!user.email) continue;
      try {
        await sendUpdatesMail(env, user, updates);
        emailsSent++;
      } catch (err) {
        errors.push({ recipient: user.name, error: err instanceof Error ? err.message : String(err) });
      }
    }
  }
  // If every send failed, leave the items unsent so next week tries again.
  if (emailsSent === 0 && errors.length > 0) {
    await recordRun(db, 'updates', 0, 0, errors);
    return;
  }

  const newest = updates[0].iso; // VERSION_HISTORY is newest first
  const sameDay = updates.filter(u => u.iso === newest).flatMap(u => u.items);
  const through: UpdatesSent = sent?.through === newest
    ? { through: newest, items: [...sent.items, ...sameDay] }
    : { through: newest, items: sameDay };
  await db.prepare(
    'INSERT INTO ui_settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
  ).bind(UPDATES_SENT_KEY, JSON.stringify(through), new Date().toISOString()).run();
  await recordRun(db, 'updates', emailsSent, updates.reduce((n, u) => n + u.items.length, 0), errors);
}
