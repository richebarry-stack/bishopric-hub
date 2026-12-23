// Who a "Text" button texts, and the phone numbers used. The hub sends nothing itself: the
// button opens the phone's own messaging app (an sms: link) with numbers and message filled in.
// Tested in tests/textRecipients.test.ts.

import { nextSunday } from './speakingInvitation';
//
// - A member's number is the one a hub admin typed in (manual_phone), or else LCR's (phone).
// - Anyone under 18, or still counted as youth (until Sep 1 of the year they turn 18), or
//   whose age isn't known, is never texted alone: both parents with a number go on the
//   text, listed first. The sender can remove one parent but not both.
// - With no parent number, there's no Text button; `blocked` says why.

export interface TextMember {
  id: number;
  first_name: string;
  last_name: string;
  preferred_first_name?: string | null;
  active?: number | boolean;
  birth_date?: string | null;
  head_of_house?: string | null;
  household_position?: string | null;
  phone?: string | null;
  manual_phone?: string | null;
  phone_kept_over?: string | null;
}

export interface TextRecipient { id: number; name: string; firstName: string; phone: string; isParent: boolean }

export interface TextPlan {
  recipients: TextRecipient[];
  /** The member must have a parent on the text. */
  needsParent: boolean;
  /** Why there's no Text button, or null when there is one. */
  blocked: string | null;
}

const PARENT_POSITIONS = new Set(['Primary Household Contact', 'Head of Household', 'Spouse of Head of House', 'Spouse']);

export const phoneDigits = (p: string | null | undefined) => (p || '').replace(/\D/g, '');

/** The number to text: the hub admin's, or else LCR's. Empty when neither has 7+ digits. */
export function memberPhone(m: Pick<TextMember, 'phone' | 'manual_phone'>): string {
  for (const p of [m.manual_phone, m.phone]) if (phoneDigits(p).length >= 7) return (p || '').trim();
  return '';
}

/**
 * True when an admin should choose between the number they typed in and a different
 * number LCR now has. Choosing the hub number records LCR's as phone_kept_over, so the
 * question only comes back if LCR's number changes again.
 */
export function phoneConflict(m: Pick<TextMember, 'phone' | 'manual_phone' | 'phone_kept_over'>): boolean {
  const mine = phoneDigits(m.manual_phone), lcr = phoneDigits(m.phone);
  return !!mine && !!lcr && mine !== lcr && lcr !== phoneDigits(m.phone_kept_over);
}

function ageOn(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = today.slice(0, 10).split('-').map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age--;
  return age;
}

/** Needs a parent on the text: under 18, still youth (until Sep 1 of the year they turn 18), or age unknown. */
export function needsParent(m: Pick<TextMember, 'birth_date'>, today: string): boolean {
  if (!m.birth_date || !/^\d{4}-\d{2}-\d{2}/.test(m.birth_date)) return true;
  if (ageOn(m.birth_date, today) < 18) return true;
  const by = Number(m.birth_date.slice(0, 4));
  return today.slice(0, 10) < `${by + 18}-09-01`;
}

const firstName = (m: TextMember) => (m.preferred_first_name || m.first_name || '').trim();
const fullName = (m: TextMember) => `${firstName(m)} ${(m.last_name || '').trim()}`.trim();
const recipient = (m: TextMember, isParent: boolean): TextRecipient =>
  ({ id: m.id, name: fullName(m), firstName: firstName(m), phone: memberPhone(m), isParent });

/** The adults in the member's household who count as parents (head of house and spouse), head first. */
export function parentsOf(member: TextMember, all: TextMember[], today: string): TextMember[] {
  const house = (member.head_of_house || '').trim();
  if (!house) return [];
  return all
    .filter(p => p.id !== member.id && (p.active ?? 1) && (p.head_of_house || '').trim() === house
      && PARENT_POSITIONS.has(p.household_position || '') && !needsParent(p, today))
    .sort((a, b) => Number(/spouse/i.test(a.household_position || '')) - Number(/spouse/i.test(b.household_position || '')));
}

/** Who to text about this member. `today` is YYYY-MM-DD. */
export function planText(member: TextMember, all: TextMember[], today: string): TextPlan {
  const own = memberPhone(member) ? [recipient(member, false)] : [];
  if (!needsParent(member, today)) {
    return { recipients: own, needsParent: false, blocked: own.length ? null : 'No phone number on file' };
  }
  const parents = parentsOf(member, all, today).map(p => recipient(p, true)).filter(p => p.phone);
  if (parents.length === 0) {
    return { recipients: [], needsParent: true, blocked: 'Under 18, and no parent has a phone number on file' };
  }
  // Parents first, so a phone that keeps only the first number never texts a minor alone.
  return { recipients: [...parents, ...own], needsParent: true, blocked: null };
}

/**
 * The sms: link that opens the phone's messaging app. iPhones, iPads and Macs take
 * "sms:/open?addresses=a,b&body=" for a group text and "sms:a&body=" for one person;
 * Android takes "sms:a,b?body=".
 */
export function smsLink(phones: string[], body: string, apple: boolean): string {
  const nums = phones.map(p => p.replace(/[^\d+]/g, '')).filter(Boolean);
  const msg = encodeURIComponent(body);
  if (!apple) return `sms:${nums.join(',')}?body=${msg}`;
  return nums.length > 1 ? `sms:/open?addresses=${nums.join(',')}&body=${msg}` : `sms:${nums[0] || ''}&body=${msg}`;
}

/** The next Sunday (today, if it's Sunday) with a sacrament meeting, skipping Sundays marked "no meeting". */
export function upcomingMeetingDate(themes: { meeting_date: string; no_meeting?: number | string | null }[], from = new Date()): string {
  const none = new Set(themes.filter(t => t.no_meeting).map(t => (t.meeting_date || '').slice(0, 10)));
  let d = nextSunday(from);
  for (let i = 0; i < 8 && none.has(d); i++) d = nextSunday(new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)) + 1));
  return d;
}

/**
 * How the prayer invite names the meeting: "today’s sacrament meeting" on that Sunday,
 * "sacrament meeting this coming Sunday, December 27" on the Friday or Saturday before it,
 * otherwise "our upcoming sacrament meeting on Sunday, December 27".
 */
export function whichMeeting(meetingDate: string, from = new Date()): string {
  const today = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
  const day = new Date(Number(meetingDate.slice(0, 4)), Number(meetingDate.slice(5, 7)) - 1, Number(meetingDate.slice(8, 10)));
  const monthDay = day.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  if (meetingDate === today) return 'today’s sacrament meeting';
  const days = Math.round((day.getTime() - new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()) / 86400000);
  if ((from.getDay() === 5 || from.getDay() === 6) && days <= 2) return `sacrament meeting this coming Sunday, ${monthDay}`;
  return `our upcoming sacrament meeting on Sunday, ${monthDay}`;
}

export type TextPurpose = 'speaker' | 'prayer' | 'interview';

/**
 * The friendly opening that says who's texting, since they may not have the sender's
 * number saved: "Hi Pat! It's Dana Sample from the ward, in case you don't have my number saved."
 */
export function opening(greet: string[], sender: string, sayWho = true): string {
  const names = greet.filter(Boolean);
  const hi = `Hi${names.length ? ` ${joinNames(names)}` : ''}!`;
  if (!sayWho) return hi;
  const name = sender.trim();
  return name
    ? `${hi} It’s ${name} from the ward, in case you don’t have my number saved.`
    : `${hi} This is a message from the bishopric.`;
}

const joinNames = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '';

/**
 * The suggested text. An adult is asked directly. A youth or child on the text is asked
 * directly too, and told their parents are included for awareness; when they aren't on it
 * (no phone, or taken off), the parents are asked whether their child will do it.
 * `meeting` is whichMeeting()'s wording, for prayers.
 */
export function suggestedMessage(o: {
  purpose: TextPurpose; recipients: TextRecipient[]; needsParent: boolean; memberId: number;
  memberFirst: string; sender: string; meeting: string;
  /** Say who's texting (on unless the sender turns it off). */
  sayWho?: boolean;
}): string {
  const child = o.recipients.find(r => r.id === o.memberId);
  const toChild = !o.needsParent || !!child;
  const greet = toChild ? (child ? [child.firstName] : o.recipients.map(r => r.firstName)) : o.recipients.filter(r => r.isParent).map(r => r.firstName);
  const hi = opening(greet, o.sender, o.sayWho ?? true);
  const who = toChild ? 'you' : o.memberFirst;
  const ask = {
    speaker: `Would ${who} be willing to speak in sacrament meeting? Let me know and we can find a Sunday that works.`,
    prayer: `Would ${who} be willing to give a prayer in ${o.meeting}? Please let me know.`,
    interview: `We'd like to set up a time to meet with ${who}. What days and times work best?`,
  }[o.purpose];
  const awareness = o.needsParent && child && o.recipients.some(r => r.isParent) ? ' Your parents are included on this text for awareness.' : '';
  return `${hi} ${ask}${awareness}`;
}
