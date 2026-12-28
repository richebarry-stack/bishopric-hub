import type { ScheduleEntryKind } from '../../shared/scheduleSpan';
import type { NotAttendingHousehold } from '../../shared/classAttendance';
import type { WeekStartSetting } from '../../shared/activityLog';
import type { BoardHub } from '../../shared/messaging';
const API_BASE = '/api';

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export type { SearchHit } from '../../shared/hubSearch';
import type { SearchHit } from '../../shared/hubSearch';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });
  if (res.status === 401 && !path.startsWith('/auth/')) {
    window.location.href = '/login';
    throw new ApiError('Unauthorized', 401);
  }
  let data: Record<string, unknown> | T;
  try {
    data = await res.json();
  } catch {
    if (!res.ok) throw new ApiError(`Request failed (${res.status})`, res.status);
    throw new ApiError('Server returned an invalid response', res.status);
  }
  if (!res.ok) throw new ApiError((data as { error?: string }).error || 'Request failed', res.status, data);
  return data as T;
}

export const api = {
  auth: {
    login: (email: string, password: string) =>
      request<{ user: User }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
    logout: () => request('/auth/logout', { method: 'POST' }),
    me: () => request<{ user: User | null }>('/auth/me'),
    register: (data: { name: string; email: string; password: string; role: string }) =>
      request('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
    changePassword: (currentPassword: string | null, newPassword: string) =>
      request('/auth/change-password', { method: 'POST', body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }) }),
    getSecurityQuestions: (email: string) =>
      request<{ question1: string; question2: string }>(`/auth/security-questions?email=${encodeURIComponent(email)}`),
    saveSecurityQuestions: (data: { question1: string; answer1: string; question2: string; answer2: string }) =>
      request('/auth/security-questions', { method: 'POST', body: JSON.stringify(data) }),
    resetByQuestions: (data: { email: string; answer1: string; answer2: string; new_password: string }) =>
      request('/auth/reset-by-questions', { method: 'POST', body: JSON.stringify(data) }),
    guest: (type: 'yc' | 'sac') =>
      request<{ user: User }>(`/auth/guest/${type}`, { method: 'POST' }),
    setEmailPreference: (enabled: boolean) =>
      request('/auth/email-preference', { method: 'PUT', body: JSON.stringify({ enabled }) }),
  },
  users: {
    list: (filter?: 'wc') => request<User[]>(`/users${filter ? `?hub=${filter}` : ''}`),
    setHub: (id: number, hub: string) =>
      request<User>(`/users/${id}/hub`, { method: 'PUT', body: JSON.stringify({ hub }) }),
  },
  search: (q: string) => request<{ q: string; hits: SearchHit[] }>(`/search?q=${encodeURIComponent(q)}`),
  navPins: {
    get: () => request<string[]>('/nav-pins'),
    set: (paths: string[]) => request<string[]>('/nav-pins', { method: 'PUT', body: JSON.stringify(paths) }),
  },
  navLabels: {
    get: () => request<{ path: string; label: string }[]>('/nav-labels'),
    set: (labels: Record<string, string>) =>
      request('/nav-labels', { method: 'POST', body: JSON.stringify(labels) }),
  },
  registrationRequests: {
    list: () => request<RegistrationRequest[]>('/registration-requests'),
    update: (id: number, data: Partial<RegistrationRequest>) =>
      request<RegistrationRequest>(`/registration-requests/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    approve: (id: number, hub?: string) =>
      request(`/registration-requests/${id}/approve`, { method: 'POST', body: JSON.stringify({ hub }) }),
    reject: (id: number) =>
      request(`/registration-requests/${id}`, { method: 'DELETE' }),
    submit: (data: { name: string; email: string; church_role: string; password: string }) =>
      request('/auth/register-request', { method: 'POST', body: JSON.stringify(data) }),
  },
  callingPipeline: {
    history: (id: number) => request<CallingPipelineHistoryEntry[]>(`/calling-pipeline/${id}/history`),
  },
  speakerNotes: {
    getAll: () => request<{ person_name: string; category: string; notes: string }[]>('/speaker-notes'),
    save: (person_name: string, category: string, notes: string) =>
      request('/speaker-notes', { method: 'POST', body: JSON.stringify({ person_name, category, notes }) }),
  },
  emailSettings: {
    get: () => request<Record<string, unknown>>('/email-settings'),
    save: (settings: Record<string, unknown>) =>
      request('/email-settings', { method: 'PUT', body: JSON.stringify(settings) }),
    preview: (type: string) =>
      request<Record<string, unknown>>('/email-preview', { method: 'POST', body: JSON.stringify({ type }) }),
  },
  appTimezone: {
    get: () => request<{ timeZone: string }>('/app-timezone'),
    save: (timeZone: string) =>
      request('/app-timezone', { method: 'PUT', body: JSON.stringify({ timeZone }) }),
  },
  messages: {
    users: () => request<MessageUser[]>('/messages/users'),
    unread: () => request<{ count: number }>('/messages/unread'),
    list: () => request<ConversationSummary[]>('/messages'),
    get: (id: number) => request<Conversation>(`/messages/${id}`),
    start: (recipient_ids: number[], subject: string, body: string) =>
      request<Conversation>('/messages', { method: 'POST', body: JSON.stringify({ recipient_ids, subject, body }) }),
    reply: (id: number, body: string) =>
      request<Conversation>(`/messages/${id}`, { method: 'POST', body: JSON.stringify({ body }) }),
    edit: (id: number, messageId: number, body: string) =>
      request<Conversation>(`/messages/${id}/messages/${messageId}`, { method: 'PUT', body: JSON.stringify({ body }) }),
    remove: (id: number, messageId: number) =>
      request<Conversation>(`/messages/${id}/messages/${messageId}`, { method: 'DELETE' }),
    leave: (id: number) => request(`/messages/${id}/leave`, { method: 'POST' }),
  },
  board: {
    unread: () => request<Partial<Record<BoardHub, number>>>('/board-unread'),
    list: (hub: BoardHub) => request<BoardPost[]>(`/board/${hub}`),
    markRead: (hub: BoardHub) => request(`/board/${hub}/read`, { method: 'POST' }),
    create: (hub: BoardHub, data: { title: string; body: string; pinned?: boolean }) =>
      request<{ id: number }>(`/board/${hub}`, { method: 'POST', body: JSON.stringify(data) }),
    update: (hub: BoardHub, id: number, data: { title?: string; body?: string; pinned?: boolean }) =>
      request(`/board/${hub}/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (hub: BoardHub, id: number) => request(`/board/${hub}/${id}`, { method: 'DELETE' }),
    reply: (hub: BoardHub, id: number, body: string) =>
      request(`/board/${hub}/${id}/replies`, { method: 'POST', body: JSON.stringify({ body }) }),
    editReply: (hub: BoardHub, id: number, replyId: number, body: string) =>
      request(`/board/${hub}/${id}/replies/${replyId}`, { method: 'PUT', body: JSON.stringify({ body }) }),
    removeReply: (hub: BoardHub, id: number, replyId: number) =>
      request(`/board/${hub}/${id}/replies/${replyId}`, { method: 'DELETE' }),
  },
  weekStart: {
    get: () => request<WeekStartSetting>('/weekly-activity/settings'),
    save: (weekday: string, hour: number) =>
      request('/weekly-activity/settings', { method: 'PUT', body: JSON.stringify({ weekday, hour }) }),
  },
  mailerSettings: {
    get: () => request<{ weekday: string; hour: number }>('/mailer-settings'),
    save: (weekday: string, hour: number) =>
      request('/mailer-settings', { method: 'PUT', body: JSON.stringify({ weekday, hour }) }),
  },
  emailVerificationStatus: {
    get: () => request<{ statuses: EmailVerificationStatus[]; cf_check_error?: string }>('/email-verification-status'),
    resend: (user_id: number) =>
      request<{ ok: boolean; error?: string }>('/email-verification-status/resend', {
        method: 'POST', body: JSON.stringify({ user_id }),
      }),
  },
  musicSundays: (year: number) => request<MusicSunday[]>(`/music-sundays?year=${year}`),
  musicSheet: {
    status: () => request<{ configured: boolean; status: MusicSheetStatus | null }>('/music-sheet/status'),
    newToken: () => request<{ token: string; sync_url: string }>('/music-sheet/token', { method: 'POST' }),
  },
  glutenFree: {
    list: () => request<GlutenFreeMember[]>('/gluten-free'),
    set: (id: number, glutenFree: boolean) =>
      request<{ ok: true }>(`/gluten-free/${id}`, { method: 'PUT', body: JSON.stringify({ gluten_free: glutenFree }) }),
  },
  wardName: {
    get: () => request<{ wardName: string }>('/ward-name'),
    save: (wardName: string) =>
      request('/ward-name', { method: 'PUT', body: JSON.stringify({ wardName }) }),
  },
  wardMembers: {
    import: (data: {
      updates: { id: number; birth_date: string }[];
      creates: { last_name: string; first_name: string; birth_date: string | null }[];
      deactivate: number[];
    }) => request<{ ok: true; updated: number; created: number; deactivated: number }>('/ward-members/import', {
      method: 'POST', body: JSON.stringify(data),
    }),
    importRecommends: (rows: { name: string; recommend_type: string | null; recommend_expires: string | null }[]) =>
      request<{ ok: true; matched: number; updated: number; unmatched: string[]; ambiguous: string[]; changed: { name: string; from: string; to: string }[] }>('/ward-members/import-recommends', {
        method: 'POST', body: JSON.stringify({ rows }),
      }),
    fullSync: (rows: { name: string; gender: string | null; birth_date: string | null }[]) =>
      request<{ ok: true; created: number; filledDetails: number; missingFromRoster: string[] }>('/ward-members/full-sync', {
        method: 'POST', body: JSON.stringify({ rows }),
      }),
    syncStakeActivations: (names: string[]) =>
      request<{ ok: true; flagged: number; cleared: number; unmatched: string[] }>('/ward-members/sync-stake-activations', {
        method: 'POST', body: JSON.stringify({ names }),
      }),
    syncCallings: (rows: { organization: string | null; calling: string; person: string; sustained_date: string | null; set_apart: boolean }[]) =>
      request<{ ok: true; created: number; updated: number; released: number; changed: { name: string; calling: string; action: string }[]; unmatched: string[] }>('/ward-members/sync-callings', {
        method: 'POST', body: JSON.stringify({ rows }),
      }),
    syncMissionaryStatus: (rows: { name: string; section: string; mission: string | null; mission_start: string | null; mission_end: string | null; received_date: string | null; assignment_made_date: string | null }[]) =>
      request<{ ok: true; created: number; updated: number; changed: { name: string; section: string; action: string }[]; unmatched: string[] }>('/ward-members/sync-missionary-status', {
        method: 'POST', body: JSON.stringify({ rows }),
      }),
  },
  automationStatus: {
    get: () => request<{ last_run: string | null; results: Record<string, { ok: boolean; error?: string; [key: string]: unknown }> }>('/automation-status'),
  },
  lcrSyncRuns: {
    clearArchived: (keep: number) =>
      request<{ deleted: number; kept: number }>('/lcr-sync-runs/clear-archived', {
        method: 'POST', body: JSON.stringify({ keep }),
      }),
  },
  presence: {
    heartbeat: (path: string, editing: boolean) =>
      request<{ others: { user_id: number; user_name: string; path: string; editing: number }[] }>('/presence', {
        method: 'POST', body: JSON.stringify({ path, editing }),
      }),
  },
  syncConduct: () => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    return request('/sync-conduct', { method: 'POST', body: JSON.stringify({ today }) });
  },
  syncTempleRecommends: () =>
    request<{ ok: boolean; created: number }>('/sync-temple-recommends', { method: 'POST' }),
  list: <T>(table: string, query?: Record<string, string>) =>
    request<T[]>(`/${table}${query ? `?${new URLSearchParams(query)}` : ''}`),
  get: <T>(table: string, id: number) => request<T>(`/${table}/${id}`),
  create: <T>(table: string, data: Record<string, unknown>) =>
    request<T>(`/${table}`, { method: 'POST', body: JSON.stringify(data) }),
  update: <T>(table: string, id: number, data: Record<string, unknown>) =>
    request<T>(`/${table}/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (table: string, id: number) =>
    request(`/${table}/${id}`, { method: 'DELETE' }),
  tithingDeclarations: {
    listPublic: () => request<Pick<TithingDeclarationSlot, 'id' | 'date' | 'start_time' | 'end_time' | 'location' | 'notes' | 'reserved_by'>[]>('/tithing-declarations/public'),
    reserve: (id: number, data: { name: string; contact?: string }) =>
      request<{ ok: boolean }>(`/tithing-declarations/${id}/reserve`, { method: 'POST', body: JSON.stringify(data) }),
  },
  interviewBooking: {
    listPublic: (calendar?: string) =>
      request<PublicInterviewSlot[]>(`/interview-booking/public${calendar ? `?with=${encodeURIComponent(calendar)}` : ''}`),
    reserve: (id: number, data: { name: string; contact: string; purpose: string }) =>
      request<{ ok: boolean }>(`/interview-booking/${id}/reserve`, { method: 'POST', body: JSON.stringify(data) }),
  },
  calendarFeed: {
    get: () => request<CalendarFeed>('/calendar-feed'),
    save: (data: { calendars: string[]; reset?: boolean }) =>
      request<CalendarFeed>('/calendar-feed', { method: 'PUT', body: JSON.stringify(data) }),
    remove: () => request<{ ok: boolean }>('/calendar-feed', { method: 'DELETE' }),
  },
  classAttendance: {
    notAttending: () => request<NotAttendingReport>('/class-attendance/not-attending'),
  },
};

export interface CalendarFeed { token: string | null; calendars: string[] }

/** Not Attending Classes (GET /class-attendance/not-attending). */
export interface NotAttendingReport {
  today: string;
  /** First day of the previous quarter; households with nobody present since then are listed. */
  since: string;
  /** Earliest month LCR's attendance report covered at the last sync. */
  window_from: string | null;
  synced_at: string | null;
  households: NotAttendingHousehold[];
}
export type { NotAttendingHousehold };

export interface PublicInterviewSlot {
  id: number; calendar: string; date: string; start_time: string; end_time: string; location: string; notes: string;
}

export interface InterviewSlot {
  id: number;
  calendar: string;
  date: string;
  start_time: string;
  end_time: string;
  location: string;
  notes: string;
  reserved_by: string | null;
  reserved_contact: string | null;
  reserved_purpose: string | null;
  reserved_at: string | null;
  schedule_entry_id: number | null;
  updated_at?: string;
  updated_by?: string;
}

export interface MemberCare {
  id: number;
  member_name: string;
  kind: string;
  added_date: string;
  move_item_id: number | null;
  checklist: string;
  notes: string;
  archived: number;
  created_by?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface WelfareCase {
  id: number;
  member_name: string;
  help_type: string;
  status: string;
  next_follow_up: string;
  notes: string;
  updated_at?: string;
  updated_by?: string;
}

export interface Funeral {
  id: number;
  deceased_name: string;
  funeral_date: string;
  funeral_time: string;
  viewing_time: string;
  location: string;
  family_contact: string;
  conducting: string;
  checklist: string;
  notes: string;
  archived: number;
  updated_at?: string;
  updated_by?: string;
}

export interface HomeboundSacrament {
  id: number;
  member_name: string;
  location: string;
  frequency: string;
  assigned_to: string;
  last_administered: string;
  notes: string;
  active: number;
  updated_at?: string;
  updated_by?: string;
}

export interface MessageUser { id: number; name: string; church_role: string }
export interface ConversationSummary {
  id: number; subject: string; last_message_at: string; unread: number;
  last_body: string; last_author: string | null; others: string | null;
}
export interface ChatMessage { id: number; user_id: number; author_name: string; body: string; created_at: string; edited_at: string | null }
export interface Conversation {
  id: number; subject: string; created_by: number; created_at: string; last_message_at: string;
  members: { user_id: number; name: string; church_role: string }[];
  messages: ChatMessage[];
}
export interface BoardReply { id: number; post_id: number; user_id: number; author_name: string; body: string; created_at: string; edited_at: string | null }
export interface BoardPost {
  id: number; hub: BoardHub; user_id: number; author_name: string; title: string; body: string;
  pinned: number; created_at: string; edited_at: string | null; last_activity_at: string; replies: BoardReply[];
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: string;
  church_role: string;
  hub: string;
  last_login?: string;
  last_access?: string;
  must_reset_password?: boolean;
  has_security_questions?: boolean;
  email_notifications?: boolean;
  email_verified?: boolean;
}

export interface EmailVerificationStatus {
  user_id: number;
  verified: boolean;
}

export interface CallingPipeline {
  id: number;
  member: string;
  calling: string;
  status: string;
  assigned_to: string;
  sustain_recorded: number;
  set_apart_recorded: number;
  release_recorded: number;
  organization: string;
  type: string; // 'Calling' | 'Release'
  /** Youth callings: the Sunday it was announced for awareness in sacrament meeting. */
  youth_announced?: string | null;
  ward_member_id: number | null;
  /** A status LCR review shows, waiting for the bishopric to accept or dismiss it. */
  lcr_suggested_status?: string | null;
  lcr_dismissed_status?: string | null;
  sustained_date: string | null;
  notes: string | null;
  updated_at: string;
  updated_by?: string;
}

export interface CallingPipelineHistoryEntry {
  id: number;
  calling_id: number;
  changed_at: string;
  changed_by: string;
  field: string;
  old_value: string | null;
  new_value: string;
}

export interface MemberCalling {
  id: number;
  ward_member_id: number;
  calling: string;
  organization: string;
  sustained_date: string | null;
  set_apart: number;
  synced_at: string;
}

export interface RosterReviewFlag {
  id: number;
  ward_member_id: number;
  flagged_at: string;
}

export interface PersonalItem {
  id: number;
  user_id: number;
  kind: 'todo' | 'note';
  title: string;
  details: string | null;
  due_date: string | null;
  importance: 'High' | 'Medium' | 'Low';
  done: number;
  done_at: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface UnfilledCalling {
  id: number;
  calling: string;
  organization: string;
  synced_at: string;
}

export interface InterviewPipeline {
  id: number;
  member: string;
  ward_member_id: number | null;
  date_recommend_expires: string;
  type_of_interview: string;
  status: string;
  assigned_to: string;
  setup_assigned_to: string;
  setup_status: string;
  calling_id: number | null;
  last_interview_datetime: string;
  next_interview_date: string;
  comments: string;
  notes: string;
  with_stake?: number;
  flagged_for_meeting?: number;
}

/** A ward member on the Gluten Free page: names only (shared with the WC and YC hubs). */
export interface GlutenFreeMember { id: number; name: string; gluten_free: boolean; current: boolean }

export interface Task {
  id: number;
  task: string;
  assigned_to: string;
  created_date: string;
  done: number;
  share_with: string;
  due_date: string;
  notes?: string | null;
  updated_at?: string;
  updated_by?: string;
}

export interface RotatingAssignment {
  id: number;
  month: string;
  plan_conduct: string;
  primary_message: string;
}

export interface BishopricMeeting {
  id: number;
  date: string;
  spiritual_thought: string;
  opening_prayer: string;
  closing_prayer: string;
  handbook_training: string;
  handbook_section: string;
  minutes: string;
  notes: string;
  updates_announcements: string;
  no_meeting: number;
  reason_not_meeting: string;
  recurrence_id: string | null;
  recurrence_interval_weeks: number | null;
  /** Rotation: the role (LCR calling, or High Councilor) each name follows; null when typed by hand. */
  opening_prayer_role?: string | null;
  closing_prayer_role?: string | null;
  handbook_training_role?: string | null;
}

export interface BishopricAgendaItem {
  id: number;
  meeting_date: string;
  item: string;
  notes: string;
  done: number;
  position: number;
  updated_at: string;
  updated_by: string | null;
  created_by: string | null;
  /** When the item was first added; copies from last week keep the original time. */
  created_at: string | null;
}

export interface BishopricMoveItem {
  id: number;
  meeting_date: string;
  kind: 'move_in' | 'move_out' | 'other';
  item: string;
  done: number;
  position: number;
  updated_at?: string;
  updated_by?: string | null;
}

export interface OutOfTown {
  id: number;
  who: string;
  start_date: string;
  end_date: string;
  notes: string;
}

export interface SacramentSpeaker {
  id: number;
  meeting_date: string;
  speaker: string;
  speaker_type: string;
  accepted: string;
  speaking_order: number;
  topic: string;
  notes: string;
  missionary_id: number | null;
  speaker_occasion: string | null;
  position: number | null;
}

export interface Prayer {
  id: number;
  meeting_date: string;
  name: string;
  opening_closing: string;
  notes: string;
}

export interface WcMeeting {
  id: number;
  date: string;
  opening_prayer: string;
  spiritual_thought: string;
  closing_prayer: string;
  notes: string;
}

export interface WcWin {
  id: number;
  date: string;
  description: string;
}

export interface WcFamilyNeed {
  id: number;
  family_name: string;
  details: string;
  status: string;
  assignments: string;
}

export interface WcDiscussionTopic {
  id: number;
  meeting_date: string;
  organization: string;
  topic: string;
  status: string;
  next_steps: string;
  help_needed: string;
}

/** What the hub knows about a Sunday, for labels on the Sacrament Music page. */
export interface MusicSheetStatus { at: string; changed_at: string | null; changes: string[] }
export interface MusicSunday { date: string; is_fast_sunday: number | null; no_meeting: number | null; theme: string | null }

export interface SacramentMusic {
  id: number;
  meeting_date: string;
  prelude_music: string;
  chorister: string;
  organist: string;
  opening_hymn: string;
  sacrament_hymn: string;
  rest_special: string;
  closing_hymn: string;
  postlude_music: string;
  child_blessing: string | null;
  confirmation: string | null;
  ordination: string | null;
  notes: string;
}

export interface SacramentTheme {
  id: number;
  meeting_date: string;
  theme: string;
  references_text: string;
  presiding: string;
  conducting: string;
  meeting_link: string;
  stake_business: string;
  ward_business: string;
  intro_remarks: string;
  recognize: string;
  closing_remarks: string;
  is_fast_sunday: number;
  /** '' for a normal meeting, otherwise why there's none ('Stake Conference' / 'General Conference'). */
  no_meeting?: string;
  /** 1 = the annual Primary children's sacrament meeting presentation. */
  is_primary_program?: number;
  sacrament_intro: string;
  high_councilor: string;
  stake_reps: string;
  updated_at?: string;
  updated_by?: string;
}

export interface SacramentAgendaNote {
  id: number;
  meeting_date: string;
  content: string;
  position: number;
}

export interface MemberNeed {
  id: number;
  who: string;
  what: string;
  type: string;
  notes: string;
  share_with: string;
  resolved: number;
  next_steps: string;
  pray_for: number;
  shared_with_wc: number;
  updated_at: string;
  updated_by?: string;
}

export interface CalendarEvent {
  id: number;
  name: string;
  dates: string;
  notes: string;
  announce_in_sacrament: number;
  share_with: string;
  updated_at?: string;
  updated_by?: string;
}

export interface MissionaryPipeline {
  id: number;
  who: string;
  notes: string;
  mission_call: string;
  temple_status: string;
  next_steps: string;
  report_date: string;
  release_date: string;
  status: string;
  ward_member_id: number | null;
  mission_end_estimated: string | null;
  pray_for: number;
  /** JSON checklist for returned missionaries (see shared/checklists.ts RM_ITEMS). */
  rm_checklist?: string;
}

export interface Baby {
  id: number;
  name: string;
  due_birth_date: string;
  status: string;
  blessing_date: string;
  church_record_created: number;
  notes: string;
  actions: string;
}

export interface ImportantLink {
  id: number;
  title: string;
  url: string;
  description: string;
}

export interface SacramentWardBusiness {
  id: number;
  meeting_date: string;
  sustainings_snapshot: string;   // JSON: AgendaCalling[]
  thanksgivings_snapshot: string; // JSON: AgendaCalling[]
}

export interface SacramentAgendaExclusion {
  id: number;
  meeting_date: string;
  calling_id: number;
  type: 'sustain' | 'thank' | 'youth';
}

export interface SacramentAnnouncement {
  id: number;
  meeting_date: string;
  title: string;
  notes: string;
  position?: number | null;
}

export interface YouthActivity {
  id: number;
  date: string;
  time: string;
  location: string;
  builders_of_faith: string;
  builders_of_faith_time: string;
  builders_of_faith_location: string;
  messengers_of_hope: string;
  messengers_of_hope_time: string;
  messengers_of_hope_location: string;
  gatherers_of_light: string;
  gatherers_of_light_time: string;
  gatherers_of_light_location: string;
  deacons: string;
  deacons_time: string;
  deacons_location: string;
  teachers: string;
  teachers_time: string;
  teachers_location: string;
  priests: string;
  priests_time: string;
  priests_location: string;
  notes: string;
  updated_at: string;
}

export interface RegistrationRequest {
  id: number;
  name: string;
  email: string;
  church_role: string;
  requested_at: string;
}

export type ScheduleCalendar = 'Bishop' | 'First Counselor' | 'Second Counselor';

export interface ScheduleEntry {
  id: number;
  calendars: string; // JSON-stringified ScheduleCalendar[]
  date: string;
  start_time: string;
  end_time: string;
  title: string;
  notes: string;
  updated_at?: string;
  updated_by?: string;
  recurrence_id?: string | null;
  recurrence_frequency?: 'daily' | 'weekly' | 'monthly_nth_weekday' | 'monthly_last_weekday' | null;
  recurrence_interval?: number | null;
  recurrence_end_date?: string | null;
  /** 'appointment' (default) or 'unavailable'. */
  kind?: ScheduleEntryKind | null;
  /** 1 = all day; start_time/end_time are ignored. */
  all_day?: number | null;
  /** Last day of a multi-day entry; null/empty = same day as `date`. */
  end_date?: string | null;
  /** Optional ward member the appointment is with. */
  ward_member_id?: number | null;
}

export interface PrayerOther {
  id: number;
  name: string;
}

export interface TithingDeclarationSlot {
  id: number;
  date: string;
  start_time: string;
  end_time: string;
  location: string;
  notes: string;
  reserved_by: string | null;
  reserved_contact: string | null;
  reserved_at: string | null;
  updated_at?: string;
  updated_by?: string;
}

export interface HubSuggestion {
  id: number;
  type: string;
  title: string;
  description: string;
  submitted_by: string;
  status: string;
  admin_notes: string;
  updated_at: string;
  hub: string;
}

export interface WardMember {
  id: number;
  first_name: string;
  last_name: string;
  preferred_first_name: string | null;
  preferred_last_name: string | null;
  active: number;
  out_of_ward: number;
  exclude_speakers: number;
  exclude_prayers: number;
  birth_date: string | null;
  gender: string | null;
  recommend_type: string | null;
  recommend_expires: string | null;
  // Synced from LCR; null = not synced yet (unknown).
  baptized: number | null;
  baptism_date: string | null;
  priesthood_office: string | null;
  ordination_date: string | null;
  /** When the LCR sync last brought in this member's ordinance details; null = never. */
  ordinances_synced_at?: string | null;
  endowed: number | null;
  endowment_date: string | null;
  sealed_to_spouse: number | null;
  sealing_date: string | null;
  spouse_name?: string | null;
  sealed_to_current_spouse?: number | null;
  sealed_to_prior_spouse?: number | null;
  head_of_house?: string | null;
  household_position?: string | null;
  /** From LCR (nightly sync). */
  phone?: string | null;
  /** Typed in by a hub admin; used before LCR's. See shared/textRecipients.ts. */
  manual_phone?: string | null;
  /** The LCR number an admin chose to keep manual_phone over. */
  phone_kept_over?: string | null;
  returned_missionary?: number | null;
  /** 'Received' or null. Set only by the LCR sync from LCR's Patriarchal Blessing Status report. */
  pb_status?: string | null;
  pb_date?: string | null;
  updated_at: string;
}

export interface LcrSyncRun {
  id: number;
  ran_at: string;
  success: number;
  error: string | null;
  roster_created: number | null;
  roster_filled: number | null;
  roster_missing: string | null; // JSON-stringified string[]
  roster_created_names: string | null; // JSON-stringified string[]
  roster_filled_names: string | null; // JSON-stringified string[]
  users_unmatched: string | null; // JSON-stringified string[] — hub accounts not found in the LCR roster
  recommend_updated: number | null;
  recommend_unmatched: string | null; // JSON-stringified string[]
  recommend_changed: string | null; // JSON-stringified {name, from, to}[]
  stake_flagged: number | null;
  stake_cleared: number | null;
  stake_unmatched: string | null; // JSON-stringified string[]
  stake_flagged_names: string | null; // JSON-stringified string[]
  stake_cleared_names: string | null; // JSON-stringified string[]
  callings_created: number | null;
  callings_updated: number | null;
  callings_released: number | null;
  callings_changed: string | null; // JSON-stringified {name, calling, action}[]
  callings_unmatched: string | null; // JSON-stringified string[]
  callings_lcr_changed: string | null; // JSON: { name, calling, action }[] — every LCR calling change, tracked or not
  missionary_created: number | null;
  missionary_updated: number | null;
  missionary_changed: string | null; // JSON-stringified {name, section, action}[]
  missionary_unmatched: string | null; // JSON-stringified string[]
  ordinances_updated: number | null;
  ordinances_changed: string | null; // JSON-stringified string[]
  ordinances_unmatched: string | null; // JSON-stringified string[]
  attendance_matched?: number | null;
  attendance_unmatched?: string | null; // JSON-stringified string[]
  moves_added?: string | null; // JSON-stringified string[]
  updated_by: string | null;
}

export interface MailerRun {
  id: number;
  ran_at: string;
  kind: string; // 'new-items' | 'weekly' | 'seed' | 'updates'
  emails_sent: number;
  items_notified: number;
  errors: string | null; // JSON-stringified {recipient, error}[]
}

export interface Ordinance {
  id: number;
  member_name: string;
  ordinance_type: string;
  status: string;
  target_date: string;
  completed_date: string;
  /** Sunday the Aaronic Priesthood candidate is presented for sustaining. */
  sustain_date?: string;
  /** 1 once the candidate has met with the bishop (checked by hand). */
  met_with_bishop?: number;
  notes: string;
  updated_at: string;
  updated_by?: string;
}

/** Not Attending Classes: a household's note, and whether it's left off the list. */
export interface AttendanceHouseholdNote {
  id: number;
  household_key: string;
  note: string;
  ignored: number;
  ignore_reason: string;
  created_by?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
}

export interface CovenantPathExclusion {
  id: number;
  category: string;
  subject_key: string;
  subject_name: string;
  reason: string;
  updated_at?: string;
  updated_by?: string;
}

export interface CovenantAgendaRow {
  id: number;
  category: string;
  subject_key: string;
  subject_name: string;
  for_bishopric: number;
  for_ward_council: number;
  note: string;
  updated_at?: string;
  updated_by?: string;
}

export interface PartMemberHousehold {
  id: number;
  household: string;
  relationships: string;
  synced_at: string;
}

export interface OrdinanceSuggestionDismissal {
  id: number;
  member_name: string;
  ordinance_type: string;
  updated_at?: string;
  updated_by?: string;
}

export interface AnnualDuty {
  id: number;
  title: string;
  month_start: number;
  month_end: number;
  notes: string;
  last_completed_year: number | null;
  sort_order: number;
  updated_at: string;
  updated_by?: string;
}

export interface YcDiscussionTopic {
  id: number;
  meeting_date: string;
  organization: string;
  status: string;
  next_steps: string;
  help_needed: string;
  updated_at?: string;
  updated_by?: string;
}

export interface YcMeeting {
  id: number;
  date: string;
  agenda: string;
  notes: string;
  updated_at: string;
  updated_by?: string;
}
