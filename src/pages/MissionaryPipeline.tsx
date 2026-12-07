import { useState } from 'react';
import { useConfirm } from '../components/ConfirmDialog';
import { useTable } from '../lib/useTable';
import type { MissionaryPipeline as MissionaryType } from '../lib/api';
import Modal from '../components/Modal';
import MemberNameInput from '../components/MemberNameInput';
import StatusBadge from '../components/StatusBadge';
import { Input, Select, Textarea } from '../components/FormFields';
import { MISSIONARY_STATUSES, MISSIONARY_TEMPLE_STATUSES } from '../lib/constants';
import Checklist, { ProgressPill } from '../components/Checklist';
import { RM_ITEMS, parseChecklist, stringifyChecklist, checklistProgress } from '../../shared/checklists';

const RELEASED = 'Released from Mission Field';

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  '0-Not at this time': { bg: 'bg-red-100', text: 'text-red-700' },
  '1-Considering': { bg: 'bg-blue-100', text: 'text-blue-700' },
  'Candidate Completing Forms': { bg: 'bg-green-100', text: 'text-green-700' },
  "Ready for Bishop's Action": { bg: 'bg-lime-100', text: 'text-lime-700' },
  'With the Stake President': { bg: 'bg-teal-100', text: 'text-teal-700' },
  'With Church Headquarters': { bg: 'bg-cyan-100', text: 'text-cyan-700' },
  'Assignment Made': { bg: 'bg-yellow-100', text: 'text-yellow-700' },
  'Postponed Mission Start Date': { bg: 'bg-amber-100', text: 'text-amber-700' },
  'Entered the MTC': { bg: 'bg-pink-100', text: 'text-pink-700' },
  'Entered the Mission Field': { bg: 'bg-orange-100', text: 'text-orange-700' },
  'On Leave': { bg: 'bg-indigo-100', text: 'text-indigo-700' },
  'Released from Mission Field': { bg: 'bg-purple-100', text: 'text-purple-700' },
  'Canceled': { bg: 'bg-gray-100', text: 'text-gray-600' },
};

const EMPTY: Partial<MissionaryType> = {
  who: '', notes: '', mission_call: '', temple_status: '', next_steps: '',
  report_date: '', release_date: '', status: '1-Considering',
};

function toDateOnly(v: string): string {
  if (!v) return '';
  return v.slice(0, 10);
}

type SortKey = 'who' | 'mission_call' | 'temple_status' | 'report_date' | 'release_date';
type SortDir = 'asc' | 'desc';

function SortHeader({ label, sortKey, current, dir, onSort }: {
  label: string; sortKey: SortKey;
  current: SortKey | null; dir: SortDir;
  onSort: (k: SortKey) => void;
}) {
  const active = current === sortKey;
  return (
    <th className="text-left px-3 py-2 font-medium text-gray-600 cursor-pointer select-none whitespace-nowrap hover:text-gray-900"
      onClick={() => onSort(sortKey)}>
      {label}{active ? (dir === 'asc' ? ' ↑' : ' ↓') : ' ↕'}
    </th>
  );
}

export default function MissionaryPipeline() {
  const { rows, isLoading, create, update, remove } = useTable<MissionaryType>('missionary-pipeline');
  const [editing, setEditing] = useState<Partial<MissionaryType> | null>(null);
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const openEdit = (m: MissionaryType) => {
    setEditing(m);
  };

  const openNew = () => {
    setEditing({ ...EMPTY });
  };

  const handleSave = async () => {
    if (!editing) return;
    const data = { ...editing };
    delete (data as Record<string, unknown>).id;
    if (editing.id) {
      await update(editing.id, data as Record<string, unknown>);
    } else {
      await create(data as Record<string, unknown>);
    }
    setEditing(null);
  };

  const handleStatusChange = async (missionary: MissionaryType, newStatus: string) => {
    await update(missionary.id, { status: newStatus } as Record<string, unknown>);
  };

  const confirmDelete = useConfirm();
  const handleDelete = async (missionaryId: number) => {
    const who = rows.find(r => r.id === missionaryId)?.who;
    if (!await confirmDelete({ message: `Delete ${who || 'this missionary'}?` })) return;
    await remove(missionaryId);
  };

  const grouped = new Map<string, MissionaryType[]>();
  for (const status of MISSIONARY_STATUSES) {
    grouped.set(status, []);
  }
  for (const r of rows) {
    const status = r.status || 'Unknown';
    if (!grouped.has(status)) grouped.set(status, []);
    grouped.get(status)!.push(r);
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold text-gray-900">Missionary Pipeline</h1>
        <button onClick={openNew} className="btn btn-primary">+ Add</button>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Prospective, currently serving, and recently returned missionaries. Once someone is Released from Mission Field, open them for a
        follow-up checklist: release, homecoming talk, reports to the high council and ward council, a calling, and a current temple recommend
        (General Handbook 24.8).
      </p>

      {isLoading ? <p className="text-gray-500 text-sm">Loading...</p> : (
        <div className="space-y-6">
          {[...grouped.entries()].map(([status, missionaries]) => {
            const sorted = sortKey ? [...missionaries].sort((a, b) => {
              let av = '', bv = '';
              if (sortKey === 'who')          { av = a.who || '';           bv = b.who || ''; }
              else if (sortKey === 'mission_call')  { av = a.mission_call || '';  bv = b.mission_call || ''; }
              else if (sortKey === 'temple_status') { av = a.temple_status || ''; bv = b.temple_status || ''; }
              else if (sortKey === 'report_date')   { av = a.report_date || '';   bv = b.report_date || ''; }
              else if (sortKey === 'release_date')  { av = a.release_date || '';  bv = b.release_date || ''; }
              return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
            }) : missionaries;

            return (
            <div key={status}>
              <h2 className="text-sm font-semibold text-gray-500 mb-2 flex items-center gap-2">
                <StatusBadge status={status} colors={STATUS_COLORS} />
                <span>({missionaries.length})</span>
              </h2>
              {missionaries.length === 0 ? (
                <div className="bg-white rounded-lg border border-gray-200 border-dashed p-3 text-center text-gray-500 text-sm">No missionaries</div>
              ) : (
                <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
                  <table className="cards-sm w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-100 bg-gray-50">
                        <SortHeader label="Who"           sortKey="who"           current={sortKey} dir={sortDir} onSort={handleSort} />
                        <th className="text-left px-3 py-2 font-medium text-gray-600">Status</th>
                        <SortHeader label="Mission Call"  sortKey="mission_call"  current={sortKey} dir={sortDir} onSort={handleSort} />
                        <SortHeader label="Temple"        sortKey="temple_status" current={sortKey} dir={sortDir} onSort={handleSort} />
                        <SortHeader label="Report"        sortKey="report_date"   current={sortKey} dir={sortDir} onSort={handleSort} />
                        <SortHeader label="Release"       sortKey="release_date"  current={sortKey} dir={sortDir} onSort={handleSort} />
                        <th className="px-3 py-2"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {sorted.map(r => (
                        <tr key={r.id} className="border-b border-gray-50 hover:bg-gray-50 cursor-pointer" onClick={() => openEdit(r)}>
                          <td className="px-3 py-2 font-medium text-gray-900">
                            {r.who}
                            {r.status === RELEASED && (() => {
                              const { done, total } = checklistProgress(RM_ITEMS, parseChecklist(r.rm_checklist));
                              return <span className="ml-2 align-middle" title="Returned-missionary follow-up"><ProgressPill done={done} total={total} /></span>;
                            })()}
                          </td>
                          <td className="px-3 py-2">
                            <select value={r.status} onClick={e => e.stopPropagation()} onChange={e => handleStatusChange(r, e.target.value)}
                              className="rounded border border-gray-300 px-2 py-1 text-xs">
                              {MISSIONARY_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                          </td>
                          <td className="px-3 py-2 text-gray-700">{r.mission_call}</td>
                          <td className="px-3 py-2 text-gray-600 text-xs">{r.temple_status}</td>
                          <td className="px-3 py-2 text-gray-600">{toDateOnly(r.report_date)}</td>
                          <td className="px-3 py-2 text-gray-600">{toDateOnly(r.release_date)}</td>
                          <td className="px-3 py-2">
                            <button onClick={e => { e.stopPropagation(); handleDelete(r.id); }} className="btn-delete" aria-label="Delete" title="Delete"><i className="ti ti-trash" aria-hidden="true" /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit Missionary' : 'New Missionary'}>
        {editing && (
          <form onSubmit={e => { e.preventDefault(); handleSave(); }} className="space-y-3">
            <MemberNameInput label="Who" value={editing.who || ''} onChange={v => setEditing({ ...editing, who: v })} required />
            <Select label="Status" value={editing.status || ''} onChange={v => setEditing({ ...editing, status: v })} options={MISSIONARY_STATUSES} />
            <Input label="Mission Call" value={editing.mission_call || ''} onChange={v => setEditing({ ...editing, mission_call: v })} />
            <Select label="Temple Status" value={editing.temple_status || ''} onChange={v => setEditing({ ...editing, temple_status: v })} options={MISSIONARY_TEMPLE_STATUSES} />
            <Input label="Next Steps" value={editing.next_steps || ''} onChange={v => setEditing({ ...editing, next_steps: v })} />
            <Input label="Report Date" value={toDateOnly(editing.report_date || '')} onChange={v => setEditing({ ...editing, report_date: v })} type="date" />
            <Input label="Release Date" value={toDateOnly(editing.release_date || '')} onChange={v => setEditing({ ...editing, release_date: v })} type="date" />
            {editing.status === RELEASED && (
              <div className="bg-purple-50 border border-purple-100 rounded-md p-3">
                <span className="block text-sm font-medium text-gray-700 mb-1">Returned-missionary follow-up</span>
                <Checklist items={RM_ITEMS} state={parseChecklist(editing.rm_checklist)}
                  onChange={next => setEditing({ ...editing, rm_checklist: stringifyChecklist(next) })} />
              </div>
            )}
            <Textarea label="Notes" value={editing.notes || ''} onChange={v => setEditing({ ...editing, notes: v })} />
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={editing.pray_for !== 0} onChange={e => setEditing({ ...editing, pray_for: e.target.checked ? 1 : 0 })} className="rounded" />
              🙏 Show on dashboard prayer list (while preparing, before the MTC)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-gray-600">Cancel</button>
              <button type="submit" className="btn btn-primary">Save</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
