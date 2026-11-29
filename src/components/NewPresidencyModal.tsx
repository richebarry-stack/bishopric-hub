import { useMemo, useState } from 'react';
import Modal from './Modal';
import MemberNameInput from './MemberNameInput';
import type { MemberCalling, WardMember } from '../lib/api';
import { displayName } from '../lib/displayName';
import { matchMember } from '../lib/nameMatch';
import { stripBold } from '../lib/richText';
import { toast } from '../lib/toast';
import { presidencyEntries, youthPresidencies, type PresidencyPick } from '../../shared/youthCallings';

const INPUT = 'block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500';

/**
 * Youth Calling Pipeline: reconstitute a whole quorum or class presidency at once. Shows
 * who holds each position now (from LCR) and creates a Calling entry for each new person
 * and a Release entry for each current holder being replaced.
 */
export default function NewPresidencyModal({ open, onClose, create, assignees, wardMembers, memberCallings, nameIndex }: {
  open: boolean;
  onClose: () => void;
  create: (data: Record<string, unknown>, opts?: { silent?: boolean }) => Promise<unknown>;
  assignees: string[];
  wardMembers: WardMember[];
  memberCallings: MemberCalling[];
  nameIndex: Map<string, WardMember>;
}) {
  const groups = useMemo(() => youthPresidencies(memberCallings), [memberCallings]);
  const [groupName, setGroupName] = useState('');
  const [next, setNext] = useState<Record<string, string>>({});
  const [assignedTo, setAssignedTo] = useState('');
  const [saving, setSaving] = useState(false);
  const group = groups.find(g => g.name === groupName) ?? groups[0];

  const memberById = useMemo(() => new Map(wardMembers.map(m => [m.id, m])), [wardMembers]);
  const holders = (position: string) => {
    const calling = `${group.name} ${position}`.toLowerCase();
    return memberCallings
      .filter(c => c.calling.trim().toLowerCase() === calling)
      .map(c => memberById.get(c.ward_member_id))
      .filter((m): m is WardMember => !!m);
  };

  const picks: PresidencyPick[] = group ? group.positions.map(position => {
    const now = holders(position)[0];
    return { position, current: now ? displayName(now) : null, next: next[position] ?? '' };
  }) : [];
  const planned = group ? presidencyEntries(group, picks) : [];

  const close = () => { setNext({}); setGroupName(''); setAssignedTo(''); onClose(); };

  const save = async () => {
    if (!group || planned.length === 0) return;
    setSaving(true);
    try {
      for (const e of planned) {
        const member = e.member ? matchMember(nameIndex, stripBold(e.member).trim()) : undefined;
        await create({
          member: e.member,
          notes: e.notes,
          calling: e.calling,
          organization: group.organization,
          status: e.type === 'Release' ? '7. In release discussion' : '1. Discussion',
          assigned_to: assignedTo,
          sustain_recorded: 0, set_apart_recorded: 0, release_recorded: 0,
          type: e.type,
          ward_member_id: member?.id ?? null,
        }, { silent: true });
      }
      const calls = planned.filter(e => e.type === 'Calling').length;
      const releases = planned.length - calls;
      toast.success(`Added ${calls} calling${calls === 1 ? '' : 's'}${releases ? ` and ${releases} release${releases === 1 ? '' : 's'}` : ''} for the ${group.name}`);
      close();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="New Presidency">
      {group && (
        <form onSubmit={e => { e.preventDefault(); save(); }} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Quorum or class</span>
              <select value={group.name} onChange={e => { setGroupName(e.target.value); setNext({}); }} className={`mt-1 ${INPUT} bg-white`}>
                {groups.map(g => <option key={g.name} value={g.name}>{g.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Assigned To</span>
              <select value={assignedTo} onChange={e => setAssignedTo(e.target.value)} className={`mt-1 ${INPUT} bg-white`}>
                <option value="">Unassigned</option>
                {assignees.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
          </div>
          <p className="text-xs text-gray-500">Every position gets an entry. Type the new person, or leave it blank to fill in later. Whoever holds a position now is released, unless you keep them in the same position.</p>
          <div className="space-y-2.5">
            {picks.map(p => {
              const others = holders(p.position).slice(1);
              return (
                <div key={p.position} className="border border-gray-200 rounded-md p-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 mb-1">
                    <span className="text-sm font-medium text-gray-800">{p.position}</span>
                    <span className="text-xs text-gray-500">
                      Now: {p.current ?? <span className="italic">vacant</span>}{others.length ? ` (also ${others.map(displayName).join(', ')})` : ''}
                    </span>
                  </div>
                  <MemberNameInput value={p.next} onChange={v => setNext(n => ({ ...n, [p.position]: v }))} minAge={11}
                    placeholder="New person (or blank to fill in later)" className={INPUT} showNote={false} />
                </div>
              );
            })}
          </div>
          {planned.length > 0 && (
            <div className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-md px-3 py-2">
              <p className="font-medium mb-0.5">Will add:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                {planned.map((e, i) => (
                  <li key={i}>{e.type === 'Release' ? `Release ${stripBold(e.member)} from` : e.member ? `Call ${stripBold(e.member)} as` : 'Open (name later):'} {e.calling}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={close} className="px-4 py-2 text-sm text-gray-600">Cancel</button>
            <button type="submit" disabled={saving || planned.length === 0}
              className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700 disabled:opacity-50">
              {saving ? 'Saving…' : `Add ${planned.length || ''} ${planned.length === 1 ? 'entry' : 'entries'}`.replace('  ', ' ')}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
