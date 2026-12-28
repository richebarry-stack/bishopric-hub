// Hub search results: every appointment, interview, calling, meeting note and more
// that mentions a name or word (Bishopric hub).
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, type SearchHit } from '../lib/api';
import { useAuth } from '../lib/auth';
import { SEARCH_GROUPS, searchWords } from '../../shared/hubSearch';

function formatDate(d: string | null): string {
  if (!d || !/^\d{4}-\d{2}-\d{2}/.test(d)) return '';
  const dt = new Date(`${d.slice(0, 10)}T12:00:00`);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** The text with each searched word marked. */
function highlight(text: string, words: string[]): ReactNode {
  if (!words.length || !text) return text;
  const re = new RegExp(`(${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(re).map((part, i) => i % 2 ? <mark key={i} className="bg-yellow-100 text-inherit rounded px-0.5">{part}</mark> : part);
}

export default function HubSearch() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const [text, setText] = useState(q);
  const [lastQ, setLastQ] = useState(q);
  if (q !== lastQ) { setLastQ(q); setText(q); }
  const navigate = useNavigate();
  const { chooseHub } = useAuth();
  const words = searchWords(q);
  const ready = words.join('').length >= 2;
  const { data, isFetching, error } = useQuery({
    queryKey: ['hub-search', q], queryFn: () => api.search(q), enabled: ready, staleTime: 30_000,
  });
  const hits = data?.hits ?? [];
  const groups = SEARCH_GROUPS.map(g => ({ ...g, hits: hits.filter(h => h.group === g.key) })).filter(g => g.hits.length);

  const open = (h: SearchHit) => {
    if (h.hub === 'wc') chooseHub('wc');
    navigate(h.path);
  };

  return (
    <div className="max-w-4xl">
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Search the hub</h1>
      <p className="text-sm text-gray-500 mb-4">
        Finds a name or word in calendar appointments, interviews, the Calling Pipeline, bishopric and council meeting notes, action items, member needs and welfare. Every word must match, in any order.
      </p>
      <form onSubmit={e => { e.preventDefault(); setParams(text.trim() ? { q: text.trim() } : {}); }} className="flex gap-2 mb-5">
        <input type="search" value={text} onChange={e => setText(e.target.value)} autoFocus
          placeholder="Name or word, e.g. Sample or recommend"
          aria-label="Search the hub"
          className="flex-1 border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
        <button type="submit" className="px-4 py-2 rounded-md bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700">Search</button>
      </form>

      {!ready ? (
        <p className="text-sm text-gray-500">Type at least two letters.</p>
      ) : error ? (
        <p className="text-sm text-red-600">Search didn’t work. Try again.</p>
      ) : isFetching && !data ? (
        <p className="text-sm text-gray-500">Searching…</p>
      ) : hits.length === 0 ? (
        <p className="text-sm text-gray-500">Nothing in the hub mentions “{q}”.</p>
      ) : (
        <>
          <p className="text-sm text-gray-600 mb-3">{hits.length} {hits.length === 1 ? 'result' : 'results'} for “{q}”, newest first.</p>
          <div className="flex flex-wrap gap-1.5 mb-5">
            {groups.map(g => (
              <a key={g.key} href={`#search-${g.key}`} className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-700 hover:bg-gray-200">
                {g.label} ({g.hits.length})
              </a>
            ))}
          </div>
          {groups.map(g => (
            <section key={g.key} id={`search-${g.key}`} className="mb-6">
              <h2 className="text-sm font-bold uppercase tracking-wider text-gray-500 mb-2">{g.label} ({g.hits.length})</h2>
              <ul className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-100">
                {g.hits.map(h => (
                  <li key={`${h.group}-${h.path}-${h.id}`}>
                    <button type="button" onClick={() => open(h)} className="w-full text-left px-4 py-2.5 hover:bg-gray-50 flex gap-4">
                      <span className="w-24 shrink-0 text-xs text-gray-500 pt-0.5">{formatDate(h.date)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-gray-900">{highlight(h.title, words)}</span>
                        {h.detail && <span className="block text-xs text-gray-500">{h.detail}</span>}
                        {h.snippet && h.snippet !== h.title && <span className="block text-xs text-gray-600 mt-0.5 line-clamp-2">{highlight(h.snippet, words)}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
