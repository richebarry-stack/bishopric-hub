import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, type AttendanceHouseholdNote, type NotAttendingHousehold } from '../lib/api';
import { useTable } from '../lib/useTable';
import Modal from '../components/Modal';
import { Input, Textarea } from '../components/FormFields';
import { quarterLabel } from '../../shared/classAttendance';

function fmtDate(d: string | null | undefined): string {
  if (!d) return '';
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtMonth(d: string | null | undefined): string {
  if (!d) return '';
  const [y, m] = d.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

type Editing = { household: NotAttendingHousehold; mode: 'note' | 'ignore'; text: string };

export default function NotAttending() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['class-attendance', 'not-attending'],
    queryFn: () => api.classAttendance.notAttending(),
  });
  const { rows: notes, create, update, remove } = useTable<AttendanceHouseholdNote>('attendance-household-notes');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [showIgnored, setShowIgnored] = useState(false);
  const [saving, setSaving] = useState(false);

  const noteByKey = useMemo(() => new Map(notes.map(n => [n.household_key, n])), [notes]);
  const households = data?.households ?? [];
  const shown = households.filter(h => !noteByKey.get(h.key)?.ignored);
  const ignored = households.filter(h => !!noteByKey.get(h.key)?.ignored);
  const nobody = shown.filter(h => !h.some_attending);
  const some = shown.filter(h => h.some_attending);
  /** Who's in the household: everyone, or for a mixed household who isn't and who is present. */
  const whoText = (h: NotAttendingHousehold) => h.some_attending
    ? `Not present: ${h.absent.join(', ')} · Present: ${h.present.join(', ')}`
    : h.members.join(', ');

  const lastPresentText = (d: string | null) => d ? fmtDate(d) : data?.window_from ? `None since ${fmtMonth(data.window_from)}` : 'None on record';
  const since = data ? fmtDate(data.since) : '';
  const prevQuarter = data ? quarterLabel(data.since) : '';

  const saveRecord = async (key: string, fields: Partial<AttendanceHouseholdNote>) => {
    const existing = noteByKey.get(key);
    const next = { note: existing?.note ?? '', ignored: existing?.ignored ?? 0, ignore_reason: existing?.ignore_reason ?? '', ...fields };
    if (existing && !next.note.trim() && !next.ignored) await remove(existing.id);
    else if (existing) await update(existing.id, next);
    else if (next.note.trim() || next.ignored) await create({ household_key: key, ...next });
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const key = editing.household.key;
      if (editing.mode === 'note') await saveRecord(key, { note: editing.text.trim() });
      else await saveRecord(key, { ignored: 1, ignore_reason: editing.text.trim() });
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = () => {
    if (!data) return;
    const rows = (list: NotAttendingHousehold[]) => list.map(h => `<tr>
<td><strong>${esc(h.name)}</strong><div class="m">${esc(whoText(h))}</div></td>
<td>${h.address.map(esc).join('<br>')}</td>
<td style="white-space:nowrap">${esc(h.phone || '')}</td>
<td style="white-space:nowrap">${esc(lastPresentText(h.last_present))}</td>
<td class="n">${esc(noteByKey.get(h.key)?.note || '')}</td></tr>`).join('');
    const head = '<thead><tr><th>Household</th><th>Address</th><th>Phone</th><th>Last present</th><th>Notes</th></tr></thead>';
    const section = (title: string, list: NotAttendingHousehold[]) => list.length
      ? `<h2>${esc(title)} (${list.length})</h2><table>${head}<tbody>${rows(list)}</tbody></table>` : '';
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Not Attending Classes</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#111;font-size:10.5pt;margin:1.5rem}
h1{font-size:15pt;margin:0 0 .2rem}h2{font-size:12pt;margin:1rem 0 .3rem}p.note{color:#444;margin:0 0 .8rem;font-size:9.5pt}
table{width:100%;border-collapse:collapse}th{text-align:left;font-size:9pt;text-transform:uppercase;color:#555;border-bottom:1.5px solid #333;padding:4px 6px}
td{vertical-align:top;padding:5px 6px;border-bottom:1px solid #ddd}tr{page-break-inside:avoid}.m{color:#555;font-size:9pt}.n{white-space:pre-wrap;font-size:9.5pt;width:28%}
@media print{@page{size:letter;margin:.6in}body{margin:0}}</style></head><body>
<h1>Households Not Attending Classes</h1>
<p class="note">Not marked present in any class or quorum since ${esc(since)} (${esc(prevQuarter)} and the current quarter so far). Current-quarter attendance may not be fully entered yet. ${shown.length} households · printed ${esc(fmtDate(data.today))}.</p>
${section('Nobody attending', nobody)}${section('Some attending', some)}
<script>window.onload=function(){window.print()}</script></body></html>`;
    const w = window.open('', '_blank');
    if (w) { w.document.write(html); w.document.close(); }
  };

  const linkBtn = 'text-xs text-blue-600 hover:text-blue-800';

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <h1 className="text-2xl font-bold text-gray-900">Not Attending Classes</h1>
        <button onClick={handlePrint} disabled={!data || shown.length === 0}
          className="bg-blue-600 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
          Print
        </button>
      </div>
      {data && (
        <>
          <p className="text-sm text-gray-600 mb-1">
            Households with someone not marked present in any class or quorum since <strong>{since}</strong> ({prevQuarter} and the current quarter so far): first where nobody attends, then where only some do.
          </p>
          <p className="text-xs text-amber-700 mb-1">Current-quarter attendance is probably not fully entered in LCR yet, so a household may be here that has come recently.</p>
          <p className="text-xs text-gray-400 mb-4">
            From LCR’s Class and Quorum Attendance{data.synced_at ? `, last synced ${fmtDate(data.synced_at)}` : ''}.
            {data.window_from ? ` LCR keeps attendance back to ${fmtMonth(data.window_from)}.` : ''} Only people on the class and quorum rolls count.
          </p>
        </>
      )}

      {isLoading ? <p className="text-gray-400 text-sm">Loading...</p>
        : error ? <p className="text-red-600 text-sm">Could not load the list.</p>
        : !data?.synced_at ? <p className="text-gray-500 text-sm text-center py-8">Class attendance hasn’t synced from LCR yet. It comes in with the Monday LCR sync.</p>
        : (
          <>
            {shown.length === 0 && (
              <p className="text-gray-500 text-sm text-center py-8">No households to show{ignored.length ? ' (the rest are ignored)' : ''}.</p>
            )}
            {([['Nobody attending', nobody], ['Some attending', some]] as const).map(([title, list]) => list.length > 0 && (
              <div key={title} className="mb-6">
                <h2 className="text-sm text-gray-700 font-semibold mb-2">{title} ({list.length})</h2>
                <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
                  <table className="cards-sm w-full text-sm">
                    <thead className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wide">
                      <tr>
                        <th className="text-left px-3 py-2 font-medium">Household</th>
                        <th className="text-left px-3 py-2 font-medium">Address</th>
                        <th className="text-left px-3 py-2 font-medium">Phone</th>
                        <th className="text-left px-3 py-2 font-medium whitespace-nowrap">Last present</th>
                        <th className="text-left px-3 py-2 font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map(h => {
                        const rec = noteByKey.get(h.key);
                        return (
                          <tr key={h.key} className="border-t border-gray-100 align-top">
                            <td className="px-3 py-2">
                              <div className="font-medium text-gray-900">{h.name}</div>
                              {h.some_attending ? (
                                <div className="text-xs">
                                  <span className="text-gray-700">Not present: {h.absent.join(', ')}</span>
                                  <span className="text-gray-400"> · Present: {h.present.join(', ')}</span>
                                </div>
                              ) : (
                                <div className="text-xs text-gray-500">{h.members.join(', ')}</div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-gray-700">{h.address.length ? h.address.map((l, i) => <div key={i}>{l}</div>) : <span className="text-gray-300">—</span>}</td>
                            <td className="px-3 py-2 text-gray-700 whitespace-nowrap">
                              {h.phone ? <a href={`tel:${h.phone.replace(/[^\d+]/g, '')}`} className="hover:underline">{h.phone}</a> : <span className="text-gray-300">—</span>}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap text-gray-700">{lastPresentText(h.last_present)}</td>
                            <td className="px-3 py-2 min-w-[12rem]">
                              {rec?.note && <p className="text-gray-700 whitespace-pre-wrap mb-1">{rec.note}</p>}
                              <div className="flex gap-3">
                                <button type="button" className={linkBtn} onClick={() => setEditing({ household: h, mode: 'note', text: rec?.note || '' })}>
                                  {rec?.note ? 'Edit note' : '+ Note'}
                                </button>
                                <button type="button" className="text-xs text-gray-500 hover:text-gray-800" onClick={() => setEditing({ household: h, mode: 'ignore', text: '' })}>
                                  Ignore
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

            {ignored.length > 0 && (
              <div className="mt-6">
                <button type="button" onClick={() => setShowIgnored(v => !v)} className="text-sm text-gray-600 hover:text-gray-900 font-medium mb-2">
                  {showIgnored ? '▾' : '▸'} Ignored ({ignored.length})
                </button>
                {showIgnored && (
                  <ul className="bg-white rounded-lg border border-gray-200 divide-y divide-gray-100 text-sm">
                    {ignored.map(h => {
                      const rec = noteByKey.get(h.key)!;
                      return (
                        <li key={h.key} className="px-3 py-2 flex flex-wrap items-start gap-x-3 gap-y-1">
                          <div className="min-w-0">
                            <span className="font-medium text-gray-800">{h.name}</span>
                            <span className="text-xs text-gray-500 italic ml-2">
                              {rec.ignore_reason || 'No reason given'}{rec.updated_by ? ` · ${rec.updated_by}` : ''}
                            </span>
                            {rec.note && <p className="text-xs text-gray-500 whitespace-pre-wrap">{rec.note}</p>}
                          </div>
                          <button type="button" className={`${linkBtn} ml-auto`} onClick={() => saveRecord(h.key, { ignored: 0, ignore_reason: '' })}>
                            Restore
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </>
        )}

      <Modal open={!!editing} onClose={() => setEditing(null)}
        title={editing?.mode === 'ignore' ? `Ignore ${editing.household.name}` : `Note: ${editing?.household.name ?? ''}`}>
        {editing && (
          <form onSubmit={e => { e.preventDefault(); handleSave(); }} className="space-y-3">
            {editing.mode === 'note' ? (
              <Textarea label="Note" rows={4} value={editing.text} onChange={v => setEditing({ ...editing, text: v })} />
            ) : (
              <>
                <p className="text-sm text-gray-600">Leaves this household off the list (and the printout) for everyone until someone restores it.</p>
                <Input label="Reason (optional)" value={editing.text} onChange={v => setEditing({ ...editing, text: v })} />
              </>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-gray-600">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700 disabled:opacity-50">
                {editing.mode === 'ignore' ? 'Ignore' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
