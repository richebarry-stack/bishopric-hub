// Not Attending Classes: households where nobody on LCR's class and quorum rolls has
// been marked present since the start of the previous quarter. Used by the API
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
}

export interface NotAttendingHousehold {
  key: string;
  /** LCR's head of house, "Last, First". */
  name: string;
  /** Everyone in the household on the class rolls, preferred first names, head first. */
  members: string[];
  address: string[];
  phone: string | null;
  /** Latest Sunday anyone in the household was marked present, or null if none on record. */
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

export function buildNotAttending(members: AttendanceMember[], since: string): NotAttendingHousehold[] {
  const onRolls = members.filter(m => m.class_roll_synced_at && !m.out_of_ward);
  const groups = new Map<string, AttendanceMember[]>();
  for (const m of onRolls) {
    const key = (m.head_of_house || `${m.last_name}, ${m.first_name}`).trim();
    groups.set(key, [...(groups.get(key) || []), m]);
  }
  const rank = (m: AttendanceMember) => m.household_position === HEAD ? 0 : m.household_position === SPOUSE ? 1 : 2;
  const out: NotAttendingHousehold[] = [];
  for (const [key, list] of groups) {
    const last = list.map(m => m.class_last_present || '').filter(Boolean).sort().pop() || null;
    if (last && last >= since) continue;
    const sorted = [...list].sort((a, b) => rank(a) - rank(b) || a.first_name.localeCompare(b.first_name));
    const withAddress = sorted.find(m => m.address_street1 || m.address_city);
    const address = withAddress ? [
      withAddress.address_street1, withAddress.address_street2,
      [[withAddress.address_city, withAddress.address_state].filter(Boolean).join(', '), withAddress.address_postal].filter(Boolean).join(' '),
    ].map(s => (s || '').trim()).filter(Boolean) : [];
    const phone = sorted.filter(m => rank(m) < 2).map(m => m.phone).find(Boolean) || null;
    out.push({
      key,
      name: key,
      members: sorted.map(m => (m.preferred_first_name || m.first_name).trim()),
      address,
      phone,
      last_present: last,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
