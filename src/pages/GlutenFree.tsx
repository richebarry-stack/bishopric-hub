import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type GlutenFreeMember } from '../lib/api';
import { useConfirm } from '../components/ConfirmDialog';

// Gluten Free: who in the ward is gluten free, shared by the Bishopric, Ward Council and
// Youth Council hubs. The flag lives on the ward member, so roster syncs keep it.

const MAX_MATCHES = 8;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const todayText = () => new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

function printList(list: GlutenFreeMember[]) {
  const rows = list.map(m => `<li>${esc(m.name)}${m.current ? '' : ' <span class="m">(no longer on the ward list)</span>'}</li>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Gluten Free</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#111;font-size:11pt;margin:1.5rem}
h1{font-size:16pt;margin:0 0 .2rem}p.note{color:#444;margin:0 0 1rem;font-size:9.5pt}
ul{columns:2;column-gap:2rem;padding-left:1.1rem;margin:0}li{padding:3px 0;break-inside:avoid}.m{color:#666;font-size:9pt}
@media print{@page{size:letter;margin:.6in}body{margin:0}}</style></head><body>
<h1>Gluten Free</h1>
<p class="note">${list.length} ${list.length === 1 ? 'person' : 'people'} · printed ${esc(todayText())}</p>
<ul>${rows}</ul>
<script>window.onload=function(){window.print()}</script></body></html>`;
  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); }
}

async function downloadPdf(list: GlutenFreeMember[]) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const left = 54, top = 60, bottom = 740, line = 18;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
  doc.text('Gluten Free', left, top);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90);
  doc.text(`${list.length} ${list.length === 1 ? 'person' : 'people'} · ${todayText()}`, left, top + 18);
  doc.setFontSize(12); doc.setTextColor(0);
  let y = top + 48;
  for (const m of list) {
    if (y > bottom) { doc.addPage(); y = top; }
    doc.text(`•  ${m.name}${m.current ? '' : '  (no longer on the ward list)'}`, left, y);
    y += line;
  }
  doc.save(`gluten-free-${new Date().toLocaleDateString('en-CA')}.pdf`);
}

export default function GlutenFree() {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { data: members = [], isLoading } = useQuery({ queryKey: ['gluten-free'], queryFn: api.glutenFree.list });
  const setFlag = useMutation({
    mutationFn: ({ id, on }: { id: number; on: boolean }) => api.glutenFree.set(id, on),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['gluten-free'] }),
  });
  const [search, setSearch] = useState('');

  const list = useMemo(() => members.filter(m => m.gluten_free), [members]);
  const matches = useMemo(() => {
    const words = search.toLowerCase().replace(/,/g, ' ').split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return members
      .filter(m => !m.gluten_free && m.current && words.every(w => m.name.toLowerCase().includes(w)))
      .slice(0, MAX_MATCHES);
  }, [members, search]);

  const add = (m: GlutenFreeMember) => { setFlag.mutate({ id: m.id, on: true }); setSearch(''); };
  const remove = async (m: GlutenFreeMember) => {
    if (await confirm({ message: `Take ${m.name} off the gluten-free list?` })) setFlag.mutate({ id: m.id, on: false });
  };

  const btn = 'px-3 py-1.5 rounded-md text-sm border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40';

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h1 className="text-2xl font-bold text-gray-900">Gluten Free</h1>
        <div className="flex gap-2">
          <button type="button" className={btn} disabled={!list.length} onClick={() => printList(list)}>Print</button>
          <button type="button" className={btn} disabled={!list.length} onClick={() => downloadPdf(list)}>Download PDF</button>
        </div>
      </div>
      <p className="text-sm text-gray-500 mb-4">Ward members who are gluten free, for sacrament, activities and meals. Shared with the Bishopric, Ward Council and Youth Council.</p>

      <div className="relative mb-4">
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Add a ward member — type a name…"
          onKeyDown={e => { if (e.key === 'Enter' && matches.length === 1) { e.preventDefault(); add(matches[0]); } }}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500" />
        {search.trim() && (
          <div className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-md shadow-lg">
            {matches.length === 0
              ? <p className="px-3 py-2 text-sm text-gray-400">No one on the ward list matches (or they’re already listed).</p>
              : matches.map(m => (
                <button key={m.id} type="button" onClick={() => add(m)}
                  className="block w-full text-left px-3 py-2 text-sm text-gray-800 hover:bg-blue-50">
                  {m.name}
                </button>
              ))}
          </div>
        )}
      </div>

      {isLoading ? <p className="text-gray-400 text-sm">Loading…</p> : list.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-200 p-8 text-center">
          <p className="text-gray-400">No one is on the gluten-free list yet.</p>
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200">
          <p className="px-3 py-2 text-xs font-medium text-gray-500 border-b border-gray-100">{list.length} {list.length === 1 ? 'person' : 'people'}</p>
          <ul>
            {list.map(m => (
              <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2 border-t border-gray-100 first:border-t-0">
                <span className="text-sm text-gray-900">
                  {m.name}
                  {!m.current && <span className="ml-2 text-xs text-amber-700">No longer on the ward list</span>}
                </span>
                <button type="button" onClick={() => remove(m)} className="text-xs text-red-500 hover:text-red-700">Remove</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
