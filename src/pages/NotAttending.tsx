import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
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

export default function NotAttending() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['class-attendance', 'not-attending'],
    queryFn: () => api.classAttendance.notAttending(),
  });

  const lastPresentText = (d: string | null) => d ? fmtDate(d) : data?.window_from ? `None since ${fmtMonth(data.window_from)}` : 'None on record';
  const since = data ? fmtDate(data.since) : '';
  const prevQuarter = data ? quarterLabel(data.since) : '';

  const handlePrint = () => {
    if (!data) return;
    const rows = data.households.map(h => `<tr>
<td><strong>${esc(h.name)}</strong><div class="m">${esc(h.members.join(', '))}</div></td>
<td>${h.address.map(esc).join('<br>')}</td>
<td style="white-space:nowrap">${esc(h.phone || '')}</td>
<td style="white-space:nowrap">${esc(lastPresentText(h.last_present))}</td></tr>`).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Not Attending Classes</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#111;font-size:10.5pt;margin:1.5rem}
h1{font-size:15pt;margin:0 0 .2rem}p.note{color:#444;margin:0 0 .8rem;font-size:9.5pt}
table{width:100%;border-collapse:collapse}th{text-align:left;font-size:9pt;text-transform:uppercase;color:#555;border-bottom:1.5px solid #333;padding:4px 6px}
td{vertical-align:top;padding:5px 6px;border-bottom:1px solid #ddd}tr{page-break-inside:avoid}.m{color:#555;font-size:9pt}
@media print{@page{size:letter;margin:.6in}body{margin:0}}</style></head><body>
<h1>Households Not Attending Classes</h1>
<p class="note">No one in the household marked present in any class or quorum since ${esc(since)} (${esc(prevQuarter)} and the current quarter so far). Current-quarter attendance may not be fully entered yet. ${data.households.length} households · printed ${esc(fmtDate(data.today))}.</p>
<table><thead><tr><th>Household</th><th>Address</th><th>Phone</th><th>Last present</th></tr></thead><tbody>${rows}</tbody></table>
<script>window.onload=function(){window.print()}</script></body></html>`;
    const w = window.open('', '_blank');
    if (w) { w.document.write(html); w.document.close(); }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <h1 className="text-2xl font-bold text-gray-900">Not Attending Classes</h1>
        <button onClick={handlePrint} disabled={!data || data.households.length === 0}
          className="bg-blue-600 text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
          Print
        </button>
      </div>
      {data && (
        <>
          <p className="text-sm text-gray-600 mb-1">
            Households where no one was marked present in any class or quorum since <strong>{since}</strong> ({prevQuarter} and the current quarter so far).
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
        : !data?.synced_at ? <p className="text-gray-500 text-sm text-center py-8">Class attendance hasn’t synced from LCR yet. It comes in with the nightly LCR sync.</p>
        : data.households.length === 0 ? <p className="text-gray-500 text-sm text-center py-8">Every household has someone marked present since {since}.</p>
        : (
          <>
            <p className="text-sm text-gray-700 font-medium mb-2">{data.households.length} household{data.households.length === 1 ? '' : 's'}</p>
            <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wide">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">Household</th>
                    <th className="text-left px-3 py-2 font-medium">Address</th>
                    <th className="text-left px-3 py-2 font-medium">Phone</th>
                    <th className="text-left px-3 py-2 font-medium whitespace-nowrap">Last present</th>
                  </tr>
                </thead>
                <tbody>
                  {data.households.map(h => (
                    <tr key={h.key} className="border-t border-gray-100 align-top">
                      <td className="px-3 py-2">
                        <div className="font-medium text-gray-900">{h.name}</div>
                        <div className="text-xs text-gray-500">{h.members.join(', ')}</div>
                      </td>
                      <td className="px-3 py-2 text-gray-700">{h.address.length ? h.address.map((l, i) => <div key={i}>{l}</div>) : <span className="text-gray-300">—</span>}</td>
                      <td className="px-3 py-2 text-gray-700 whitespace-nowrap">
                        {h.phone ? <a href={`tel:${h.phone.replace(/[^\d+]/g, '')}`} className="hover:underline">{h.phone}</a> : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-gray-700">{lastPresentText(h.last_present)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
    </div>
  );
}
