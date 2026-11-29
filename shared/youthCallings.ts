// Which Calling Pipeline entries belong on the Youth Calling Pipeline page: callings for
// youth members. Tested in tests/youthCallings.test.ts.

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

// Callings held by youth (the priests quorum president is the bishop, so it's left out).
const YOUTH_CALLING = /^(?:(?:deacons|teachers) quorum (?:president|first counselor|second counselor|secretary)|priests quorum (?:first assistant|second assistant|secretary)|young women class (?:president|first counselor|second counselor|secretary))\b/i;

export function isYouthCallingName(calling: string | null | undefined): boolean {
  return YOUTH_CALLING.test((calling || '').replace(/\*\*/g, '').trim());
}

/**
 * A pipeline entry is a youth entry when its member is a youth, or, when it has no
 * matched member (e.g. "find someone new"), when the calling is one youth hold.
 */
export function isYouthEntry(member: { birth_date?: string | null } | null | undefined, calling: string | null | undefined, today: string): boolean {
  return member ? isYouthAge(member.birth_date, today) : isYouthCallingName(calling);
}
