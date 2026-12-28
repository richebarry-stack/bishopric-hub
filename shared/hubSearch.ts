// Hub search (Bishopric hub): matches every word of the query, in any order, so
// "Dana Sample" finds "Sample, Dana" and "Interview with Dana Sample".

/** The words to match: lowercased, at most 6, each at least 1 character. */
export function searchWords(q: string): string[] {
  return q.toLowerCase().replace(/[,;]+/g, ' ').split(/\s+/).map(w => w.trim()).filter(Boolean).slice(0, 6);
}

/** A LIKE pattern for one word, with % and _ escaped (use ESCAPE '\'). */
export function likePattern(word: string): string {
  return `%${word.replace(/[\\%_]/g, m => `\\${m}`)}%`;
}

/** A short piece of the text around the first word found, or the start of the text. */
export function snippet(text: string, words: string[], room = 70): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return '';
  const lower = flat.toLowerCase();
  const at = words.map(w => lower.indexOf(w)).filter(i => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, at - room);
  const end = Math.min(flat.length, at + room * 2);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end).trim()}${end < flat.length ? '…' : ''}`;
}

export interface SearchHit {
  /** Group key, e.g. 'appointments'. */
  group: string;
  id: number;
  /** YYYY-MM-DD when known. */
  date: string | null;
  title: string;
  detail: string;
  snippet: string;
  /** Page that holds the entry; hub is set when it lives in another hub (Ward Council). */
  path: string;
  hub?: 'wc';
}

export const SEARCH_GROUPS: { key: string; label: string }[] = [
  { key: 'appointments', label: 'Calendar appointments' },
  { key: 'interviews', label: 'Interviews' },
  { key: 'callings', label: 'Calling Pipeline' },
  { key: 'bishopric', label: 'Bishopric meetings' },
  { key: 'tasks', label: 'Action items' },
  { key: 'members', label: 'Member needs & care' },
  { key: 'welfare', label: 'Welfare' },
  { key: 'yc', label: 'Youth Council' },
  { key: 'wc', label: 'Ward Council' },
];

/** The interview page that lists an interview type. */
export function interviewPath(type: string | null | undefined): string {
  if (type === 'Youth 12-15' || type === 'Youth 16-17') return '/youth-interviews';
  if (type === 'Endowed Temple Rec' || type === 'Limited') return '/temple-interviews';
  return '/other-interviews';
}

/** The schedule page for an appointment's calendars (JSON list of calendar names). */
export function schedulePath(calendars: string | null | undefined): string {
  try {
    const list = JSON.parse(calendars || '[]') as string[];
    return list.includes('Bishop') ? '/bishop-schedule' : '/counselor-schedule';
  } catch { return '/bishop-schedule'; }
}
