import { useState, useMemo } from 'react';
import { useTable } from '../lib/useTable';
import type { Ordinance, OrdinanceSuggestionDismissal, WardMember, SacramentTheme } from '../lib/api';
import { isAaronicOffice, appendSustainingLine, removeSustainingLine, lcrOrdinanceStatus } from '../../shared/ordinances';
import { buildNameIndex, matchMember } from '../../shared/nameMatch';
import { toast } from '../lib/toast';
import Modal from '../components/Modal';
import MemberNameInput from '../components/MemberNameInput';
import StatusBadge from '../components/StatusBadge';
import { Input, Select, Textarea } from '../components/FormFields';
import { ORDINANCE_TYPES, ORDINANCE_STATUSES, ORDINANCE_STATUS_COLORS } from '../lib/constants';
import { useConfirm } from '../components/ConfirmDialog';
import { legalName } from '../lib/displayName';

const EMPTY: Partial<Ordinance> = { member_name: '', ordinance_type: '', status: 'Upcoming', target_date: '', completed_date: '', sustain_date: '', met_with_bishop: 0, notes: '' };

function isSunday(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}/.test(d || '')) return false;
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, day).getDay() === 0;
}

/** Display a legal "Last, First" name as "First Last" for the pulpit. */
function pulpitName(name: string): string {
  if (!name.includes(',')) return name.trim();
  const [last, first] = name.split(',').map(p => p.trim());
  return first ? `${first} ${last}` : name.trim();
}

/** The word for an ordinance having been done: "Ordained" for a priesthood office. */
function doneWord(type: string): string {
  return type === 'Baptism' ? 'Baptized' : type === 'Confirmation' ? 'Confirmed' : 'Ordained';
}

const isDone = (status: string | undefined) => status === 'Completed' || status === 'Recorded';

/** Checking Ordained marks it Completed, which puts "Record in LCR" in the clerks' My Actions. */
function withDone(o: Partial<Ordinance>, done: boolean): Partial<Ordinance> {
  if (done) {
    if (isDone(o.status)) return o;
    return { ...o, status: 'Completed', completed_date: o.completed_date || new Date().toLocaleDateString('en-CA') };
  }
  return { ...o, status: o.sustain_date ? 'Sustained' : o.met_with_bishop ? 'Interviewed' : 'Upcoming', completed_date: '' };
}

/** LCR dates can be partial ("2026-03" or "2026"); show what's there. */
function lcrDate(v: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) {
    const [y, m, d] = v.slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  if (/^\d{4}-\d{2}$/.test(v)) {
    const [y, m] = v.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }
  return v;
}

function toDateOnly(v: string): string {
  if (!v) return '';
  return v.slice(0, 10);
}

interface Suggestion { name: string; ordinance_type: string; age: number; }

function suggestionKey(name: string, ordinanceType: string): string {
  return `${name.trim().toLowerCase()}|${ordinanceType}`;
}

// Baptism candidates: any child turning 8 this calendar year. Aaronic Priesthood
// advancement (young men only): 12 -> Deacon, 14 -> Teacher, 16 -> Priest, in the
// year they turn that age, per General Handbook guidance.
function suggestionsFromRoster(members: WardMember[], existing: Ordinance[]): Suggestion[] {
  const year = new Date().getFullYear();
  const tracked = new Set(existing.map(o => `${o.member_name.trim().toLowerCase()}|${o.ordinance_type}`));
  const out: Suggestion[] = [];
  for (const m of members) {
    if (!m.active || !m.birth_date) continue;
    const birthYear = parseInt(m.birth_date.slice(0, 4), 10);
    if (!birthYear) continue;
    const ageThisYear = year - birthYear;
    const add = (type: string) => {
      const name = legalName(m);
      const key = `${name.trim().toLowerCase()}|${type}`;
      if (!tracked.has(key)) out.push({ name, ordinance_type: type, age: ageThisYear });
    };
    if (ageThisYear === 8) add('Baptism');
    if (m.gender === 'M') {
      if (ageThisYear === 12) add('Deacon');
      else if (ageThisYear === 14) add('Teacher');
      else if (ageThisYear === 16) add('Priest');
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export default function Ordinances() {
  const { rows, isLoading, create, update, remove } = useTable<Ordinance>('ordinances');
  const { rows: wardMembers } = useTable<WardMember>('ward-members');
  const themes = useTable<SacramentTheme>('sacrament-themes');
  const [editing, setEditing] = useState<Partial<Ordinance> | null>(null);
  const { rows: dismissals, create: createDismissal } = useTable<OrdinanceSuggestionDismissal>('ordinance-suggestion-dismissals');
  // Hides a dismissed suggestion immediately while the save is in flight.
  const [pendingDismissed, setPendingDismissed] = useState<Set<string>>(new Set());
  const confirm = useConfirm();

  const suggestions = useMemo(() => {
    const dismissed = new Set(pendingDismissed);
    for (const d of dismissals) dismissed.add(suggestionKey(d.member_name, d.ordinance_type));
    return suggestionsFromRoster(wardMembers, rows).filter(s => !dismissed.has(suggestionKey(s.name, s.ordinance_type)));
  }, [wardMembers, rows, dismissals, pendingDismissed]);

  const rosterHasBirthDates = useMemo(() => wardMembers.some(m => m.birth_date), [wardMembers]);
  const nameIndex = useMemo(() => buildNameIndex(wardMembers.filter(m => m.active)), [wardMembers]);
  // Ordained (or baptized) comes straight from the LCR sync's ordinance details.
  const lcrStatus = (o: Ordinance) => lcrOrdinanceStatus(o.ordinance_type, matchMember(nameIndex, o.member_name));

  // Puts (or moves) the Aaronic Priesthood sustaining line in that Sunday's Ward Business.
  const syncSustaining = async (name: string, office: string, date: string, previousDate: string) => {
    const said = pulpitName(name);
    if (previousDate && previousDate !== date) {
      const old = themes.rows.find(t => t.meeting_date.slice(0, 10) === previousDate);
      if (old?.ward_business) {
        const next = removeSustainingLine(old.ward_business, said, office);
        if (next !== old.ward_business) await themes.update(old.id, { ward_business: next }, { silent: true });
      }
    }
    if (!date) return;
    const existing = themes.rows.find(t => t.meeting_date.slice(0, 10) === date);
    const next = appendSustainingLine(existing?.ward_business || '', said, office);
    if (existing && next === existing.ward_business) return;
    if (existing) await themes.update(existing.id, { ward_business: next }, { silent: true });
    else await themes.create({ meeting_date: date, ward_business: next }, { silent: true });
    toast.success(`Added to Ward Business for ${date}`);
  };

  const handleSave = async () => {
    if (!editing) return;
    const data = { ...editing };
    delete (data as Record<string, unknown>).id;
    const previous = editing.id ? rows.find(r => r.id === editing.id) : undefined;
    const office = data.ordinance_type || '';
    const sustainDate = isAaronicOffice(office) ? (data.sustain_date || '').slice(0, 10) : '';
    if (!isAaronicOffice(office)) data.sustain_date = '';
    if (sustainDate && (data.status === 'Upcoming' || data.status === 'Interviewed')) data.status = 'Sustained';
    if (editing.id) await update(editing.id, data as Record<string, unknown>);
    else await create(data as Record<string, unknown>);
    if (isAaronicOffice(office) && data.member_name) {
      await syncSustaining(data.member_name, office, sustainDate, (previous?.sustain_date || '').slice(0, 10));
    }
    setEditing(null);
  };

  const trackSuggestion = (s: Suggestion) => {
    create({ member_name: s.name, ordinance_type: s.ordinance_type, status: 'Upcoming', target_date: '', completed_date: '', notes: '' });
  };

  const dismissSuggestion = (s: Suggestion) => {
    const key = suggestionKey(s.name, s.ordinance_type);
    setPendingDismissed(prev => new Set(prev).add(key));
    createDismissal({ member_name: s.name, ordinance_type: s.ordinance_type }, { silent: true }).catch(() => {
      setPendingDismissed(prev => { const next = new Set(prev); next.delete(key); return next; });
    });
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <h1 className="text-2xl font-bold text-gray-900">Ordinances</h1>
        <button onClick={() => setEditing({ ...EMPTY })} className="btn btn-primary">+ Add</button>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Baptisms and Aaronic Priesthood advancement, tracked from discussion through recording. For a deacon, teacher or priest, pick the
        Sunday he'll be presented for sustaining and it's added to that Sunday's Ward Business; once Completed, the clerk gets a
        "Record in LCR" item in My Actions.
        Suggestions below are computed automatically from birth dates on Ward Members.
        Each December, young men who will turn 12, 14, or 16 next year (Deacon, Teacher, or Priest) are added to this tracker automatically, a month ahead of the new year.
      </p>

      {!rosterHasBirthDates && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4 text-sm text-amber-800">
          No birth dates are on file yet, so no suggestions can be computed. Add birth dates for children and youth on the{' '}
          <span className="font-medium">Ward Members</span> page to see suggested candidates here.
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
          <h2 className="text-sm font-semibold text-blue-800 mb-2">Suggested this year ({suggestions.length})</h2>
          <div className="space-y-1.5">
            {suggestions.map(s => (
              <div key={`${s.name}|${s.ordinance_type}`} className="flex items-center justify-between bg-white rounded-md px-3 py-2 border border-blue-100">
                <span className="text-sm text-gray-800">{s.name} <span className="text-gray-500">— {s.ordinance_type} (turns {s.age} this year)</span></span>
                <div className="flex items-center gap-2">
                  <button onClick={() => trackSuggestion(s)} className="btn btn-primary btn-xs">Track</button>
                  <button onClick={() => dismissSuggestion(s)} className="text-xs px-2 py-1 rounded text-gray-500 hover:bg-gray-100">Dismiss</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {isLoading ? <p className="text-gray-500 text-sm">Loading...</p> : rows.length === 0 ? (
        <p className="text-gray-500 text-sm text-center py-8">No ordinances tracked yet — use "+ Add" above, or track a suggestion above.</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {rows.map(o => (
            <div key={o.id} className="bg-white rounded-lg border border-gray-200 p-4 cursor-pointer hover:shadow-sm" onClick={() => setEditing(o)}>
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-medium text-gray-900">{o.member_name}</h3>
                <div className="flex items-center gap-2">
                  <StatusBadge status={o.status} colors={ORDINANCE_STATUS_COLORS} />
                  <button onClick={async e => { e.stopPropagation(); if (await confirm(`Delete ${o.member_name} — ${o.ordinance_type}?`)) remove(o.id); }} className="btn-delete" aria-label="Delete" title="Delete"><i className="ti ti-trash" aria-hidden="true" /></button>
                </div>
              </div>
              <div className="text-sm text-gray-500 space-y-0.5">
                <p>{o.ordinance_type}</p>
                {o.target_date && <p>Target: {toDateOnly(o.target_date)}</p>}
                {o.sustain_date && <p>Sustaining: {toDateOnly(o.sustain_date)}</p>}
                {o.completed_date && <p>Completed: {toDateOnly(o.completed_date)}</p>}
              </div>
              <div className="mt-2 pt-2 border-t border-gray-100 text-sm space-y-1">
                <label className="flex items-center gap-2 text-gray-700 w-fit" onClick={e => e.stopPropagation()}>
                  <input type="checkbox" checked={!!o.met_with_bishop}
                    onChange={e => update(o.id, { met_with_bishop: e.target.checked ? 1 : 0 }, { silent: true })} />
                  Met with bishop
                </label>
                <label className="flex items-center gap-2 text-gray-700 w-fit" onClick={e => e.stopPropagation()}>
                  <input type="checkbox" checked={isDone(o.status)} disabled={o.status === 'Recorded'}
                    onChange={e => {
                      const next = withDone(o, e.target.checked);
                      update(o.id, { status: next.status, completed_date: next.completed_date }, { silent: true });
                    }} />
                  {doneWord(o.ordinance_type)}
                  {o.status === 'Completed' && <span className="text-xs text-amber-700">· clerks to record in LCR</span>}
                  {o.status === 'Recorded' && <span className="text-xs text-gray-500">· recorded</span>}
                </label>
                {(() => {
                  const lcr = lcrStatus(o);
                  if (!lcr) return null;
                  const verb = o.ordinance_type === 'Baptism' ? 'Baptized' : 'Ordained';
                  return lcr.done
                    ? <p className="text-green-700">✓ {verb} in LCR{lcr.date ? ` (${lcrDate(lcr.date)})` : ''}</p>
                    : <p className="text-gray-500">Not yet {verb.toLowerCase()} in LCR</p>;
                })()}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit Ordinance' : 'New Ordinance'}>
        {editing && (
          <form onSubmit={e => { e.preventDefault(); handleSave(); }} className="space-y-3">
            <MemberNameInput label="Member" format="legal" value={editing.member_name || ''} onChange={v => setEditing({ ...editing, member_name: v })} required />
            <Select label="Ordinance" value={editing.ordinance_type || ''} onChange={v => setEditing({ ...editing, ordinance_type: v })} options={ORDINANCE_TYPES} required />
            <Select label="Status" value={editing.status || ''} onChange={v => setEditing({ ...editing, status: v })} options={ORDINANCE_STATUSES} />
            <Input label="Target Date" value={toDateOnly(editing.target_date || '')} onChange={v => setEditing({ ...editing, target_date: v })} type="date" />
            {isAaronicOffice(editing.ordinance_type) && (
              <div>
                <Input label="Sustain in sacrament meeting on" value={toDateOnly(editing.sustain_date || '')} onChange={v => setEditing({ ...editing, sustain_date: v })} type="date" />
                <p className="text-xs text-gray-500 mt-1">
                  Saving adds the sustaining to that Sunday's Ward Business (General Handbook 18.10.3) and moves the status to Sustained.
                </p>
                {editing.sustain_date && !isSunday(editing.sustain_date) && <p className="text-xs text-amber-700 mt-1">That date isn't a Sunday.</p>}
              </div>
            )}
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={!!editing.met_with_bishop} onChange={e => setEditing({ ...editing, met_with_bishop: e.target.checked ? 1 : 0 })} />
              Met with bishop
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={isDone(editing.status)} onChange={e => setEditing(withDone(editing, e.target.checked))} />
              {doneWord(editing.ordinance_type || '')}
              <span className="text-xs text-gray-500">(the clerks get a “Record in LCR” item)</span>
            </label>
            <Input label="Completed Date" value={toDateOnly(editing.completed_date || '')} onChange={v => setEditing({ ...editing, completed_date: v })} type="date" />
            <Textarea label="Notes" value={editing.notes || ''} onChange={v => setEditing({ ...editing, notes: v })} />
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
