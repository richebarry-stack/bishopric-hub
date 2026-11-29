import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Modal from '../../components/Modal';
import { Input, Checkbox } from '../../components/FormFields';
import { useTable } from '../../lib/useTable';
import type { BishopricMeeting, MemberCalling, User, WardMember } from '../../lib/api';
import { toast } from '../../lib/toast';
import {
  ROTATION_FIELDS, ROTATION_SETTINGS_KEY, nextRotationIndex, planRotation, roleHolder, rotationRoleOptions, sundaysBetween,
  type RotationAssignment, type RotationPeople,
} from '../../../shared/bishopricRotation';

type Create = (data: Record<string, unknown>, opts?: { silent?: boolean }) => Promise<unknown>;
type Update = (id: number, data: Record<string, unknown>, opts?: { silent?: boolean }) => Promise<unknown>;

const LABELS: Record<string, string> = { opening_prayer: 'Opening', closing_prayer: 'Closing', handbook_training: 'Handbook' };
const day = (d: string) => d.slice(0, 10);
const fmt = (d: string) => new Date(`${day(d)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** The rotation's saved role order, plus who holds each role now. */
function useRotation() {
  const { data: settings } = useQuery({
    queryKey: ['ui-settings', ROTATION_SETTINGS_KEY],
    queryFn: async () => {
      const res = await fetch(`/api/ui-settings/${ROTATION_SETTINGS_KEY}`);
      return res.ok ? await res.json() as { roles?: string[] } : {};
    },
  });
  const { rows: callings } = useTable<MemberCalling>('member-callings');
  const { rows: members } = useTable<WardMember>('ward-members');
  const { data: users = [] } = useQuery<User[]>({ queryKey: ['users'], queryFn: () => fetch('/api/users').then(r => r.json()) });
  const people: RotationPeople = useMemo(() => ({ callings, members, users }), [callings, members, users]);
  const options = useMemo(() => rotationRoleOptions(callings), [callings]);
  return { roles: settings?.roles ?? [], options, people };
}

/** Where the rotation picks up for meetings on or after `from`. */
function startIndexBefore(meetings: BishopricMeeting[], roles: string[], from: string): number {
  const last = meetings
    .filter(m => day(m.date) < from && !m.no_meeting && m.opening_prayer_role && roles.includes(m.opening_prayer_role))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return nextRotationIndex(roles, last?.opening_prayer_role);
}

/** Names and roles to save for one meeting's assignments. */
function assignmentFields(plan: RotationAssignment, people: RotationPeople, existing: Partial<BishopricMeeting> | null, replace: boolean) {
  const out: Record<string, string> = {};
  for (const f of ROTATION_FIELDS) {
    if (existing && !replace && (existing[f] || '').trim()) continue;
    const role = plan[`${f}_role`];
    out[`${f}_role`] = role;
    out[f] = roleHolder(role, people) ?? existing?.[f] ?? '';
  }
  return out;
}

function Preview({ rows, people }: { rows: { date: string; plan: RotationAssignment }[]; people: RotationPeople }) {
  if (rows.length === 0) return null;
  const shown = rows.slice(0, 6);
  return (
    <div className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-md px-3 py-2 space-y-0.5">
      {shown.map(r => (
        <p key={r.date}>
          <span className="font-medium text-gray-700">{fmt(r.date)}:</span>{' '}
          {ROTATION_FIELDS.map(f => `${LABELS[f]} ${roleHolder(r.plan[`${f}_role`], people) ?? r.plan[`${f}_role`]}`).join(' · ')}
        </p>
      ))}
      {rows.length > shown.length && <p className="text-gray-400">…and {rows.length - shown.length} more</p>}
    </div>
  );
}

/** Pick and order the roles in the rotation, and apply it to existing meetings. */
export function RotationModal({ open, onClose, meetings, update }: { open: boolean; onClose: () => void; meetings: BishopricMeeting[]; update: Update }) {
  const queryClient = useQueryClient();
  const { roles: saved, options, people } = useRotation();
  const [draft, setDraft] = useState<string[] | null>(null);
  const roles = draft ?? saved;
  const [from, setFrom] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);

  const allRoles = [...roles, ...options.filter(o => !roles.includes(o))];
  const toggle = (r: string, on: boolean) => setDraft(on ? [...roles, r] : roles.filter(x => x !== r));
  const move = (r: string, dir: -1 | 1) => {
    const i = roles.indexOf(r), j = i + dir;
    if (j < 0 || j >= roles.length) return;
    const next = [...roles];
    [next[i], next[j]] = [next[j], next[i]];
    setDraft(next);
  };

  const targets = meetings.filter(m => day(m.date) >= from && !m.no_meeting).sort((a, b) => a.date.localeCompare(b.date));
  const plans = roles.length ? planRotation(targets.length, roles, startIndexBefore(meetings, roles, from)) : [];
  const changing = targets.map((m, i) => ({ m, fields: plans[i] ? assignmentFields(plans[i], people, m, replace) : {} }))
    .filter(x => Object.keys(x.fields).length > 0);

  const saveRoles = async () => {
    const res = await fetch(`/api/ui-settings/${ROTATION_SETTINGS_KEY}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roles }),
    });
    if (!res.ok) throw new Error('Could not save the rotation');
    await queryClient.invalidateQueries({ queryKey: ['ui-settings', ROTATION_SETTINGS_KEY] });
    setDraft(null);
  };

  const apply = async () => {
    setBusy(true);
    try {
      await saveRoles();
      for (const { m, fields } of changing) await update(m.id, fields, { silent: true });
      toast.success(`Rotation applied to ${changing.length} meeting${changing.length === 1 ? '' : 's'}`);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not apply the rotation');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={() => { setDraft(null); onClose(); }} title="Assignment Rotation">
      <div className="space-y-4">
        <div>
          <p className="text-sm font-medium text-gray-700">Roles in the rotation</p>
          <p className="text-xs text-gray-500 mb-2">
            In order. Each week the opening prayer goes to the next role, and the closing prayer and handbook training to the next two after it.
            Names come from LCR callings (High Councilor from the hub’s High Councilor account) and change on upcoming meetings when someone new gets the calling.
          </p>
          <ul className="border border-gray-200 rounded-md divide-y divide-gray-100">
            {allRoles.map(r => {
              const on = roles.includes(r);
              const who = roleHolder(r, people);
              return (
                <li key={r} className="flex items-center gap-2 px-2.5 py-1.5 text-sm">
                  <input type="checkbox" checked={on} onChange={e => toggle(r, e.target.checked)} className="rounded border-gray-300" aria-label={`Include ${r}`} />
                  <span className={`flex-1 min-w-0 ${on ? 'text-gray-800' : 'text-gray-400'}`}>
                    {on && <span className="text-gray-400 mr-1">{roles.indexOf(r) + 1}.</span>}{r}
                    <span className="text-xs text-gray-500 ml-2">{who ?? <span className="italic">vacant</span>}</span>
                  </span>
                  {on && (
                    <span className="flex gap-1 shrink-0">
                      <button type="button" onClick={() => move(r, -1)} className="text-gray-400 hover:text-gray-700 px-1" aria-label={`Move ${r} up`}>↑</button>
                      <button type="button" onClick={() => move(r, 1)} className="text-gray-400 hover:text-gray-700 px-1" aria-label={`Move ${r} down`}>↓</button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {roles.length > 0 && roles.length < 3 && <p className="text-xs text-amber-700 mt-1">With fewer than 3 roles, someone will have two assignments the same week.</p>}
        </div>

        <div className="border-t border-gray-100 pt-3 space-y-2">
          <p className="text-sm font-medium text-gray-700">Apply to existing meetings</p>
          <Input label="Starting" type="date" value={from} onChange={setFrom} />
          <Checkbox label="Replace names already filled in" checked={replace} onChange={setReplace} />
          {roles.length === 0 ? <p className="text-xs text-gray-500">Pick at least one role.</p>
            : changing.length === 0 ? <p className="text-xs text-gray-500">No meetings to change{replace ? '' : ' (they’re already filled in)'}.</p>
            : <p className="text-xs text-gray-500">Changes {changing.length} meeting{changing.length === 1 ? '' : 's'}. Meetings marked “No bishopric meeting” are skipped.</p>}
          <Preview rows={targets.map((m, i) => ({ date: m.date, plan: plans[i] })).filter(r => r.plan)} people={people} />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={() => { setDraft(null); onClose(); }} className="px-4 py-2 text-sm text-gray-600">Cancel</button>
          <button type="button" disabled={busy || !draft} onClick={async () => { try { await saveRoles(); toast.success('Rotation saved'); } catch { toast.error('Could not save the rotation'); } }}
            className="px-4 py-2 border border-blue-600 text-blue-600 rounded-md text-sm hover:bg-blue-50 disabled:opacity-50">Save roles</button>
          <button type="button" disabled={busy || changing.length === 0} onClick={apply}
            className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700 disabled:opacity-50">
            {busy ? 'Applying…' : 'Save and apply'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Add a meeting every Sunday in a date range, with the rotation filled in. */
export function AddMeetingsModal({ open, onClose, meetings, create, onAdded }: {
  open: boolean; onClose: () => void; meetings: BishopricMeeting[]; create: Create; onAdded: (firstDate: string) => void;
}) {
  const { roles, people } = useRotation();
  const nextYear = new Date().getFullYear() + 1;
  const [from, setFrom] = useState(`${nextYear}-01-01`);
  const [to, setTo] = useState(`${nextYear}-12-31`);
  const [useRotationNames, setUseRotationNames] = useState(true);
  const [busy, setBusy] = useState(false);

  const have = new Set(meetings.map(m => day(m.date)));
  const sundays = from && to && from <= to ? sundaysBetween(from, to) : [];
  const fresh = sundays.filter(d => !have.has(d));
  // The rotation keeps its weekly step through meetings that already exist in the range.
  const sequence = sundays.filter(d => !have.has(d) || !meetings.find(m => day(m.date) === d)?.no_meeting);
  const plans = useRotationNames && roles.length ? planRotation(sequence.length, roles, startIndexBefore(meetings, roles, from)) : [];
  const planFor = (d: string) => plans[sequence.indexOf(d)];

  const add = async () => {
    setBusy(true);
    try {
      for (const date of fresh) {
        const plan = planFor(date);
        await create({
          date, spiritual_thought: '', opening_prayer: '', closing_prayer: '', handbook_training: '', handbook_section: '',
          minutes: '', notes: '', updates_announcements: '', no_meeting: 0, reason_not_meeting: '',
          ...(plan ? assignmentFields(plan, people, null, true) : {}),
        }, { silent: true });
      }
      toast.success(`Added ${fresh.length} meeting${fresh.length === 1 ? '' : 's'}`);
      onAdded(fresh[0]);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Add Meetings">
      <form onSubmit={e => { e.preventDefault(); add(); }} className="space-y-3">
        <p className="text-xs text-gray-500">Adds a bishopric meeting every Sunday from the first date through the last. Sundays that already have a meeting are left as they are.</p>
        <div className="grid grid-cols-2 gap-3">
          <Input label="From" type="date" value={from} onChange={setFrom} required />
          <Input label="Through" type="date" value={to} onChange={setTo} required />
        </div>
        <Checkbox label={roles.length ? 'Fill in assignments from the rotation' : 'Fill in assignments from the rotation (set up the rotation first)'}
          checked={useRotationNames && roles.length > 0} onChange={setUseRotationNames} />
        <p className="text-xs text-gray-500">
          {fresh.length === 0 ? 'No new Sundays in that range.' : `Adds ${fresh.length} meeting${fresh.length === 1 ? '' : 's'}: ${fmt(fresh[0])} – ${fmt(fresh[fresh.length - 1])}.`}
          {sundays.length > fresh.length ? ` ${sundays.length - fresh.length} already have a meeting.` : ''}
        </p>
        {plans.length > 0 && <Preview rows={fresh.map(d => ({ date: d, plan: planFor(d) })).filter(r => r.plan)} people={people} />}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600">Cancel</button>
          <button type="submit" disabled={busy || fresh.length === 0}
            className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700 disabled:opacity-50">
            {busy ? 'Adding…' : `Add ${fresh.length} meeting${fresh.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
