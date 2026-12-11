// Not Attending Classes: households where someone on LCR's class and quorum rolls hasn't
// been marked present since the start of the previous quarter (nobody in the household, or
// only some of them). Used by the API
// (functions/api/_lib/reports.ts) and tested in tests/classAttendance.test.ts.

export interface AttendanceMember {
  id: number;
  first_name: string;
  last_name: string;
  preferred_first_name?: string | null;
  preferred_last_name?: string | null;
  head_of_house?: string | null;
  household_position?: string | null;
  address_street1?: string | null;
  address_street2?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  address_postal?: string | null;
  phone?: string | null;
  class_last_present?: string | null;
  class_roll_synced_at?: string | null;
  out_of_ward?: number | null;
  birth_date?: string | null;
  baptized?: number | null;
}

export interface NotAttendingHousehold {
  key: string;
  /** LCR's head of house, "Last, First". */
  name: string;
  /** Everyone in the household on the class rolls, head first: preferred first name, plus the
   *  last name when it differs from the household's, and "(not a member)" for anyone 9 or
   *  older who isn't baptized. */
  members: string[];
  /** Those not present since the quarter began, and those who were. */
  absent: string[];
  present: string[];
  /** True when some of the household attends (present isn't empty). */
  some_attending: boolean;
  address: string[];
  phone: string | null;
  /** Latest Sunday anyone not attending was marked present, or null if none on record. */
  last_present: string | null;
}

const HEAD = 'Primary Household Contact';
const SPOUSE = 'Spouse of Head of House';

/** First day (YYYY-MM-DD) of the calendar quarter before the one `today` is in. */
export function previousQuarterStart(today: string): string {
  const [y, m] = today.split('-').map(Number);
  const q = Math.floor((m - 1) / 3); // 0..3
  const prevQ = (q + 3) % 4;
  const year = q === 0 ? y - 1 : y;
  return `${year}-${String(prevQ * 3 + 1).padStart(2, '0')}-01`;
}

/** "Jul–Sep 2026" for a quarter's first day. */
export function quarterLabel(start: string): string {
  const [y, m] = start.split('-').map(Number);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${names[m - 1]}–${names[m + 1]} ${y}`;
}

/** Not baptized and 9 or older on `today` (younger unbaptized children are children of record). */
export function isNonMember(m: AttendanceMember, today: string): boolean {
  if (m.baptized !== 0 || !m.birth_date || !/^\d{4}-\d{2}-\d{2}/.test(m.birth_date)) return false;
  const [y, mo, d] = m.birth_date.slice(0, 10).split('-').map(Number);
  const [ty, tmo, td] = today.split('-').map(Number);
  const age = ty - y - (tmo < mo || (tmo === mo && td < d) ? 1 : 0);
  return age >= 9;
}

export function buildNotAttending(members: AttendanceMember[], since: string, today?: string): NotAttendingHousehold[] {
  const onRolls = members.filter(m => m.class_roll_synced_at && !m.out_of_ward);
  const groups = new Map<string, AttendanceMember[]>();
  for (const m of onRolls) {
    const key = (m.head_of_house || `${m.last_name}, ${m.first_name}`).trim();
    groups.set(key, [...(groups.get(key) || []), m]);
  }
  const rank = (m: AttendanceMember) => m.household_position === HEAD ? 0 : m.household_position === SPOUSE ? 1 : 2;
  const out: NotAttendingHousehold[] = [];
  for (const [key, list] of groups) {
    const attended = (m: AttendanceMember) => !!m.class_last_present && m.class_last_present >= since;
    if (list.every(attended)) continue;
    const surname = key.split(',')[0].trim().toLowerCase();
    const label = (m: AttendanceMember) => {
      const first = (m.preferred_first_name || m.first_name).trim();
      const last = (m.preferred_last_name || m.last_name).trim();
      const name = last.toLowerCase() === surname ? first : `${first} ${last}`;
      return today && isNonMember(m, today) ? `${name} (not a member)` : name;
    };
    const sorted = [...list].sort((a, b) => rank(a) - rank(b) || a.first_name.localeCompare(b.first_name));
    const absentList = sorted.filter(m => !attended(m));
    const last = absentList.map(m => m.class_last_present || '').filter(Boolean).sort().pop() || null;
    const withAddress = sorted.find(m => m.address_street1 || m.address_city);
    const address = withAddress ? [
      withAddress.address_street1, withAddress.address_street2,
      [[withAddress.address_city, withAddress.address_state].filter(Boolean).join(', '), withAddress.address_postal].filter(Boolean).join(' '),
    ].map(s => (s || '').trim()).filter(Boolean) : [];
    const phone = sorted.filter(m => rank(m) < 2).map(m => m.phone).find(Boolean) || null;
    out.push({
      key,
      name: key,
      members: sorted.map(label),
      absent: absentList.map(label),
      present: sorted.filter(attended).map(label),
      some_attending: absentList.length < sorted.length,
      address,
      phone,
      last_present: last,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
