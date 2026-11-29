// Bishopric meeting assignment rotation: opening prayer, closing prayer and handbook
// training rotate through an ordered list of roles. Each role is an LCR calling (from the
// nightly callings sync), or High Councilor (the hub's High Councilor account, since stake
// callings aren't on the ward roster). A meeting stores the role behind each name so the
// name follows the calling to whoever holds it next. Used by the Bishopric Meeting Planning
// page and the daily job in functions/api/jobs.ts; tested in tests/bishopricRotation.test.ts.

export const ROTATION_FIELDS = ['opening_prayer', 'closing_prayer', 'handbook_training'] as const;
export type RotationField = typeof ROTATION_FIELDS[number];
export const ROTATION_SETTINGS_KEY = 'bishopric_rotation';
export const HIGH_COUNCILOR = 'High Councilor';

export interface RotationPeople {
  callings: { calling: string; ward_member_id: number }[];
  members: { id: number; first_name: string; last_name: string; preferred_first_name?: string | null; preferred_last_name?: string | null; active?: number | null }[];
  users: { name: string; church_role?: string | null }[];
}

const ROTATION_CALLING = /^(bishop|bishopric (first|second) counselor|ward (assistant )?(executive secretary|clerk)\b.*)$/i;

/** The roles that can be in the rotation: the bishopric and clerk callings LCR lists, then High Councilor. */
export function rotationRoleOptions(callings: { calling: string }[]): string[] {
  const order = ['Bishop', 'Bishopric First Counselor', 'Bishopric Second Counselor', 'Ward Executive Secretary', 'Ward Assistant Executive Secretary', 'Ward Clerk'];
  const found = [...new Set(callings.map(c => c.calling.trim()).filter(c => ROTATION_CALLING.test(c)))];
  found.sort((a, b) => {
    const ia = order.indexOf(a), ib = order.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  });
  return [...found, HIGH_COUNCILOR];
}

/** Who holds the role now, as "First Last" (preferred names), or null when it's vacant. */
export function roleHolder(role: string, people: RotationPeople): string | null {
  if (role === HIGH_COUNCILOR) return people.users.find(u => u.church_role === HIGH_COUNCILOR)?.name?.trim() || null;
  const byId = new Map(people.members.map(m => [m.id, m]));
  const holders = people.callings
    .filter(c => c.calling.trim().toLowerCase() === role.toLowerCase())
    .map(c => byId.get(c.ward_member_id))
    .filter((m): m is NonNullable<typeof m> => !!m && m.active !== 0)
    .map(m => `${(m.preferred_first_name || m.first_name).trim().split(/\s+/)[0]} ${(m.preferred_last_name || m.last_name).trim()}`)
    .sort();
  return holders[0] ?? null;
}

/** Every Sunday from `from` through `to` (YYYY-MM-DD). */
export function sundaysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7));
  while (out.length < 400) {
    const s = d.toISOString().slice(0, 10);
    if (s > to.slice(0, 10)) break;
    out.push(s);
    d.setUTCDate(d.getUTCDate() + 7);
  }
  return out;
}

/** Where the rotation picks up: the role after the last meeting's opening prayer role, else the first. */
export function nextRotationIndex(roles: string[], lastOpeningRole: string | null | undefined): number {
  const i = lastOpeningRole ? roles.indexOf(lastOpeningRole) : -1;
  return i < 0 ? 0 : (i + 1) % roles.length;
}

export type RotationAssignment = Record<`${RotationField}_role`, string>;

/**
 * One shared order: each meeting's opening prayer moves to the next role, and the closing
 * prayer and handbook training go to the next two after it.
 */
export function planRotation(count: number, roles: string[], startIndex: number): RotationAssignment[] {
  if (roles.length === 0) return [];
  return Array.from({ length: count }, (_, i) => {
    const at = (k: number) => roles[(startIndex + i + k) % roles.length];
    return { opening_prayer_role: at(0), closing_prayer_role: at(1), handbook_training_role: at(2) };
  });
}
