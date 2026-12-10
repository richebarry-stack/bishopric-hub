// The LCR ordinance sync reports each updated member as "First Last (part; part)".
// Returned-missionary changes ride along in that report but aren't ordinances, so the
// sync history shows them with missionary status instead.

const RM_PART = /^(now a|no longer a) returned missionary$/;

export interface SplitOrdinanceChanges {
  /** Entries with at least one non-missionary change, missionary parts removed. */
  ordinances: string[];
  /** "First Last (now a returned missionary)" entries. */
  returnedMissionary: string[];
  /** Entries that had only a returned-missionary change (not ordinance updates). */
  missionaryOnly: number;
}

export function splitOrdinanceChanges(entries: string[]): SplitOrdinanceChanges {
  const out: SplitOrdinanceChanges = { ordinances: [], returnedMissionary: [], missionaryOnly: 0 };
  for (const entry of entries) {
    const m = /^(.+?) \((.*)\)$/.exec(entry);
    if (!m) { out.ordinances.push(entry); continue; }
    const [, name, detail] = m;
    const parts = detail.split('; ');
    const rm = parts.filter(p => RM_PART.test(p));
    const rest = parts.filter(p => !RM_PART.test(p));
    for (const p of rm) out.returnedMissionary.push(`${name} (${p})`);
    if (rest.length > 0) out.ordinances.push(`${name} (${rest.join('; ')})`);
    else out.missionaryOnly++;
  }
  return out;
}
