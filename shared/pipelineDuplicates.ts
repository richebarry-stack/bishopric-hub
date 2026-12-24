/**
 * Spots duplicate Calling Pipeline entries: the same person with more than one
 * still-open entry for the same calling and the same type (two calls, or two releases).
 * Entries that are done in LCR (Calling/Release complete) or declined don't count.
 */
export const DUPLICATE_IGNORED_STATUSES = new Set(['8. Calling complete', '13. Release complete', '14. Declined']);

export interface DuplicateCandidate {
  id: number;
  /** Who the entry is for: a ward-member id key, or a normalized name; empty when unknown. */
  memberKey: string;
  calling: string | null | undefined;
  type: string | null | undefined;
  status: string | null | undefined;
}

const callingKey = (c: string | null | undefined) => (c || '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Map of entry id → the ids of the other entries it duplicates. */
export function findDuplicates(rows: DuplicateCandidate[]): Map<number, number[]> {
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    if (DUPLICATE_IGNORED_STATUSES.has(r.status ?? '')) continue;
    const calling = callingKey(r.calling);
    if (!r.memberKey || !calling) continue;
    const key = `${r.type === 'Release' ? 'Release' : 'Calling'}|${r.memberKey}|${calling}`;
    groups.set(key, [...(groups.get(key) ?? []), r.id]);
  }
  const out = new Map<number, number[]>();
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    for (const id of ids) out.set(id, ids.filter(o => o !== id));
  }
  return out;
}
