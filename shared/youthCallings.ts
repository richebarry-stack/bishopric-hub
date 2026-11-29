// Which Calling Pipeline entries belong on the Youth Calling Pipeline page (callings for
// youth members), and the youth quorum and class presidencies for "New Presidency".
// Tested in tests/youthCallings.test.ts.

/** Youth: from January of the year they turn 12 until their 18th birthday. */
export function isYouthAge(birthDate: string | null | undefined, today: string): boolean {
  if (!birthDate) return false;
  const [by, bm, bd] = birthDate.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = today.slice(0, 10).split('-').map(Number);
  if (!by || !ty) return false;
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age--;
  return ty - by >= 12 && age < 18;
}

export interface YouthPresidency {
  /** The calling-name prefix, e.g. "Deacons Quorum" or "Builders of Faith". */
  name: string;
  organization: 'Aaronic Priesthood' | 'Young Women';
  positions: string[];
}

const PRESIDENCY = ['President', 'First Counselor', 'Second Counselor', 'Secretary'];

/** The Aaronic Priesthood quorums' youth presidencies (the bishop is the priests quorum president). */
export const QUORUM_PRESIDENCIES: YouthPresidency[] = [
  { name: 'Deacons Quorum', organization: 'Aaronic Priesthood', positions: PRESIDENCY },
  { name: 'Teachers Quorum', organization: 'Aaronic Priesthood', positions: PRESIDENCY },
  { name: 'Priests Quorum', organization: 'Aaronic Priesthood', positions: ['First Assistant', 'Second Assistant', 'Secretary'] },
];

// Young Women class names used in LCR. A ward can name its classes; any other class shows
// up from LCR's callings (see youthPresidencies).
const YW_CLASSES = ['Builders of Faith', 'Gatherers of Light', 'Messengers of Hope', 'Young Women Class'];
const ADULT_PREFIX = /^(young women|young men|relief society|elders quorum|primary|sunday school|stake|ward|bishop)\b/i;

function split(calling: string): { prefix: string; position: string } | null {
  const plain = calling.replace(/\*\*/g, '').trim();
  const m = plain.match(/^(.+?)\s+(President|First Counselor|Second Counselor|Secretary|First Assistant|Second Assistant)$/i);
  return m ? { prefix: m[1].trim(), position: m[2] } : null;
}

/** True for callings held by youth: quorum presidencies, priests quorum assistants and secretary, and class presidencies. */
export function isYouthCallingName(calling: string | null | undefined, organization?: string | null): boolean {
  const parts = split(calling || '');
  if (!parts) return false;
  const quorum = QUORUM_PRESIDENCIES.find(q => q.name.toLowerCase() === parts.prefix.toLowerCase());
  if (quorum) return quorum.positions.some(p => p.toLowerCase() === parts.position.toLowerCase());
  if (/assistant/i.test(parts.position) || ADULT_PREFIX.test(parts.prefix)) return false;
  if (YW_CLASSES.some(c => c.toLowerCase() === parts.prefix.toLowerCase())) return true;
  // A ward-named Young Women class, e.g. "Bright Hope President" in the Young Women organization.
  return /young women/i.test(organization || '');
}

/** The youth presidencies to offer: the quorums, plus each Young Women class LCR lists. */
export function youthPresidencies(callings: { calling: string; organization?: string | null }[]): YouthPresidency[] {
  const classes = new Set<string>();
  for (const c of callings) {
    const plain = (c.calling || '').replace(/\*\*/g, '').trim();
    const cls = YW_CLASSES.find(n => n !== 'Young Women Class' && plain.toLowerCase().startsWith(n.toLowerCase()));
    if (cls) { classes.add(cls); continue; }
    const parts = split(plain);
    if (parts && /young women/i.test(c.organization || '') && isYouthCallingName(plain, c.organization)) classes.add(parts.prefix);
  }
  return [
    ...QUORUM_PRESIDENCIES,
    ...[...classes].sort().map(name => ({ name, organization: 'Young Women' as const, positions: PRESIDENCY })),
  ];
}

/**
 * A pipeline entry is a youth entry when its member is a youth, or, when it has no
 * matched member (e.g. "find someone new"), when the calling is one youth hold.
 */
export function isYouthEntry(member: { birth_date?: string | null } | null | undefined, calling: string | null | undefined, today: string, organization?: string | null): boolean {
  return member ? isYouthAge(member.birth_date, today) : isYouthCallingName(calling, organization);
}

export interface PresidencyPick {
  position: string;
  /** Who holds it now in LCR (display name), if anyone. */
  current: string | null;
  /** The new person typed in, or '' to add the position with the name to fill in later. */
  next: string;
}

export interface PresidencyEntry { type: 'Calling' | 'Release'; member: string; calling: string; notes: string }

/**
 * What "New Presidency" creates: a Calling entry for every position, and a Release entry
 * for each current holder being replaced. A blank name makes a Calling entry with no
 * member yet, to fill in later. Someone kept in the same position isn't released or called again.
 */
export function presidencyEntries(group: YouthPresidency, picks: PresidencyPick[]): PresidencyEntry[] {
  const norm = (s: string) => s.replace(/\*\*/g, '').trim().toLowerCase();
  const out: PresidencyEntry[] = [];
  for (const p of picks) {
    const next = p.next.trim();
    if (next && p.current && norm(p.current) === norm(next)) continue;
    const calling = `${group.name} ${p.position}`;
    if (p.current) out.push({ type: 'Release', member: p.current, calling, notes: '' });
    const plainCurrent = p.current ? p.current.replace(/\*\*/g, '').trim() : '';
    out.push({ type: 'Calling', member: next, calling, notes: !next && plainCurrent ? `Replacement for ${plainCurrent}` : '' });
  }
  return out;
}
