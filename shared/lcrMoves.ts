// Turns LCR's Members Moved In / Members Moved Out reports into one line per household
// for the bishopric meeting's Move-ins and Move-outs lists. Used by the LCR sync endpoint
// (functions/api/_lib/lcrSync.ts, /ward-members/sync-moves); tested in tests/lcrMoves.test.ts.

export interface MovedInRow {
  /** "Last, Given Names" as LCR shows it. */
  name: string;
  age: number | null;
  /** YYYY-MM-DD */
  move_date: string;
  prior_unit: string;
  /** "Primary Household Contact", "Spouse", "Household Member" */
  position: string;
  address: string;
}

export interface MovedOutRow {
  name: string;
  /** YYYY-MM-DD, or '' */
  birth_date: string;
  move_date: string;
  new_unit: string;
}

export interface MoveEntry {
  kind: 'move_in' | 'move_out';
  /** The line added to the meeting, e.g. "Sam, Jenna and Owen Parker (from Riverside Ward, Nov 2)". */
  text: string;
  /** Ledger keys for everyone in the household ("kind|name|move_date"). */
  keys: string[];
  /** Surname and first names, for spotting a household someone already typed in. */
  surnames: string[];
  firsts: string[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "23 Nov 2026" → "2026-11-23"; null when it doesn't parse. */
export function parseLcrDate(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
  if (!m) return null;
  const mi = MONTHS.indexOf(m[2].slice(0, 1).toUpperCase() + m[2].slice(1, 3).toLowerCase());
  if (mi < 0) return null;
  return `${m[3]}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

function shortDate(d: string): string {
  const [, m, day] = d.split('-').map(Number);
  return `${MONTHS[m - 1]} ${day}`;
}

export function moveKey(kind: MoveEntry['kind'], name: string, moveDate: string): string {
  return `${kind}|${name.trim()}|${moveDate}`;
}

function splitName(name: string): { last: string; first: string } {
  const [last, rest = ''] = name.split(',').map(s => s.trim());
  return { last, first: rest.split(/\s+/)[0] || '' };
}

function joinAnd(list: string[]): string {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/** "Sam, Jenna and Owen Parker"; several surnames are separated by "; ". */
function householdNames(people: { last: string; first: string }[]): string {
  const bySurname = new Map<string, string[]>();
  for (const p of people) bySurname.set(p.last, [...(bySurname.get(p.last) || []), p.first || p.last]);
  return [...bySurname].map(([last, firsts]) => `${joinAnd(firsts)} ${last}`).join('; ');
}

type Display = (lcrName: string) => { last: string; first: string } | null;

const RANK: Record<string, number> = { 'Primary Household Contact': 0, 'Head of Household': 0, Spouse: 1 };

/**
 * One entry per household. Move-ins are grouped by address; a newborn (age 0, no prior
 * unit) is a birth, not a move-in, and is left out. Move-outs are grouped by move date and
 * new unit, since that report has no household column. `display` can swap in a preferred name.
 */
export function buildMoveEntries(movedIn: MovedInRow[], movedOut: MovedOutRow[], display: Display = () => null): MoveEntry[] {
  const names = (n: string) => display(n) || splitName(n);
  const out: MoveEntry[] = [];

  const inGroups = new Map<string, MovedInRow[]>();
  for (const r of movedIn) {
    if (r.age === 0 && !r.prior_unit.trim()) continue;
    const key = r.address.trim().toLowerCase() || `name:${r.name}`;
    inGroups.set(key, [...(inGroups.get(key) || []), r]);
  }
  for (const rows of inGroups.values()) {
    const sorted = [...rows].sort((a, b) => (RANK[a.position] ?? 2) - (RANK[b.position] ?? 2) || (b.age ?? 0) - (a.age ?? 0));
    const people = sorted.map(r => names(r.name));
    const date = sorted.map(r => r.move_date).sort()[0];
    const prior = sorted.find(r => r.prior_unit.trim())?.prior_unit.trim();
    out.push({
      kind: 'move_in',
      text: `${householdNames(people)} (${prior ? `from ${prior}, ` : ''}${shortDate(date)})`,
      keys: sorted.map(r => moveKey('move_in', r.name, r.move_date)),
      surnames: [...new Set(people.map(p => p.last))],
      firsts: people.map(p => p.first).filter(Boolean),
    });
  }

  const outGroups = new Map<string, MovedOutRow[]>();
  for (const r of movedOut) {
    const key = `${r.move_date}|${r.new_unit.trim().toLowerCase()}`;
    outGroups.set(key, [...(outGroups.get(key) || []), r]);
  }
  for (const rows of outGroups.values()) {
    const sorted = [...rows].sort((a, b) => (a.birth_date || '9999').localeCompare(b.birth_date || '9999'));
    const people = sorted.map(r => names(r.name));
    const unit = sorted[0].new_unit.trim();
    out.push({
      kind: 'move_out',
      text: `${householdNames(people)} (${unit ? `to ${unit}, ` : ''}${shortDate(sorted[0].move_date)})`,
      keys: sorted.map(r => moveKey('move_out', r.name, r.move_date)),
      surnames: [...new Set(people.map(p => p.last))],
      firsts: people.map(p => p.first).filter(Boolean),
    });
  }
  return out;
}

/** True when someone already typed this household in (the surname and one of the first names appear). */
export function alreadyListed(entry: MoveEntry, existingTexts: string[]): boolean {
  const lower = existingTexts.map(t => t.toLowerCase());
  return lower.some(t => entry.surnames.some(s => t.includes(s.toLowerCase())) && entry.firsts.some(f => t.includes(f.toLowerCase())));
}
