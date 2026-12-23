import { useState, useMemo, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTable } from '../lib/useTable';
import { toast } from '../lib/toast';
import { useConfirm } from '../components/ConfirmDialog';
import { useAuth } from '../lib/auth';
import { legalName } from '../lib/displayName';
import type { WardMember, MemberCalling, RosterReviewFlag } from '../lib/api';
import WardMemberImport from '../components/WardMemberImport';
import { formatRecommendDate } from '../components/interviews/shared';
import { memberPhone, phoneConflict } from '../../shared/textRecipients';

// Most recent sustained date among a member's LCR-sourced callings, or null if none.
function maxSustainedDate(lcr: MemberCalling[]): string | null {
  let max: string | null = null;
  for (const c of lcr) {
    if (c.sustained_date && (!max || c.sustained_date > max)) max = c.sustained_date;
  }
  return max;
}

function currentAge(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const today = new Date();
  const bd = new Date(birthDate + 'T12:00:00');
  let age = today.getFullYear() - bd.getFullYear();
  const m = today.getMonth() - bd.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < bd.getDate())) age--;
  return age;
}

function ageGroup(birthDate: string | null): 'adult' | 'youth' | 'child' | 'unknown' {
  if (!birthDate) return 'unknown';
  const birthYear = parseInt(birthDate.slice(0, 4));
  const ageThisYear = new Date().getFullYear() - birthYear;
  if (ageThisYear < 12) return 'child';
  if (ageThisYear < 18) return 'youth';
  return 'adult';
}

function AgeTag({ birthDate }: { birthDate: string | null }) {
  const age = currentAge(birthDate);
  if (age === null) return null;
  return <span className="text-xs text-gray-500 font-normal ml-1.5">age {age}</span>;
}

/** LCR's number, or the one a hub admin typed in (used first). Only admins can add or change the hub number. */
function PhoneCell({ member, isAdmin, onSave }: { member: WardMember; isAdmin: boolean; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const shown = memberPhone(member);
  if (editing) {
    return (
      <input type="tel" autoFocus defaultValue={member.manual_phone || ''} placeholder="Phone"
        onBlur={e => { setEditing(false); if (e.target.value.trim() !== (member.manual_phone || '')) onSave(e.target.value.trim()); }}
        onKeyDown={e => { if (e.key === 'Escape') setEditing(false); if (e.key === 'Enter') e.currentTarget.blur(); }}
        className="text-xs rounded border border-gray-300 px-1.5 py-0.5 w-32" />
    );
  }
  const label = shown || (isAdmin ? 'Add phone' : '—');
  const hubNote = member.manual_phone ? <span className="block text-[11px] text-gray-500">added in hub</span> : null;
  if (!isAdmin) return <span className="text-xs text-gray-600">{label}{hubNote}</span>;
  return (
    <button type="button" onClick={() => setEditing(true)} title={member.manual_phone ? 'Added in the hub. Clear it to use LCR’s number.' : 'Add a number when LCR has none'}
      className="text-xs text-left text-gray-600 hover:text-blue-600 hover:underline" aria-label={`Edit phone for ${legalName(member)}`}>
      {label}{hubNote}
    </button>
  );
}

function BirthDateCell({ member, onSave }: { member: WardMember; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <input
        type="date"
        autoFocus
        defaultValue={member.birth_date || ''}
        onBlur={e => { setEditing(false); if (e.target.value && e.target.value !== member.birth_date) onSave(e.target.value); }}
        onKeyDown={e => { if (e.key === 'Escape') setEditing(false); }}
        className="text-xs rounded border border-gray-300 px-1.5 py-0.5"
      />
    );
  }
  return (
    <button type="button" onClick={() => setEditing(true)}
      className="text-xs text-gray-500 hover:text-blue-600 hover:underline" aria-label={`Edit birth date for ${legalName(member)}`}>
      {member.birth_date || 'Set birth date'}
    </button>
  );
}

function NameCell({ member, onSave }: { member: WardMember; onSave: (fields: { first_name: string; last_name: string }) => void }) {
  const [editing, setEditing] = useState(false);
  const [first, setFirst] = useState(member.first_name);
  const [last, setLast] = useState(member.last_name);

  if (editing) {
    const commit = () => {
      setEditing(false);
      const f = first.trim(), l = last.trim();
      if (l && (f !== member.first_name || l !== member.last_name)) onSave({ first_name: f, last_name: l });
      else { setFirst(member.first_name); setLast(member.last_name); }
    };
    return (
      <div className="flex gap-1"
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) commit(); }}>
        <input autoFocus value={last} onChange={e => setLast(e.target.value)} placeholder="Last"
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(false); }}
          className="text-sm rounded border border-gray-300 px-1.5 py-0.5 w-24" />
        <input value={first} onChange={e => setFirst(e.target.value)} placeholder="First"
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(false); }}
          className="text-sm rounded border border-gray-300 px-1.5 py-0.5 w-24" />
      </div>
    );
  }
  return (
    <button type="button" onClick={() => setEditing(true)} className="text-left hover:text-blue-600" aria-label={`Edit name for ${legalName(member)}`}>
      {legalName(member)}
    </button>
  );
}

function PreferredNameCell({ member, onSave }: { member: WardMember; onSave: (fields: { preferred_first_name: string; preferred_last_name: string }) => void }) {
  const [editing, setEditing] = useState(false);
  const [first, setFirst] = useState(member.preferred_first_name || '');
  const [last, setLast] = useState(member.preferred_last_name || '');

  if (editing) {
    const commit = () => {
      setEditing(false);
      const f = first.trim(), l = last.trim();
      if (f !== (member.preferred_first_name || '') || l !== (member.preferred_last_name || '')) {
        onSave({ preferred_first_name: f, preferred_last_name: l });
      }
    };
    return (
      <div className="flex gap-1"
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) commit(); }}>
        <input autoFocus value={last} onChange={e => setLast(e.target.value)} placeholder="Last"
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(false); }}
          className="text-xs rounded border border-gray-300 px-1.5 py-0.5 w-20" />
        <input value={first} onChange={e => setFirst(e.target.value)} placeholder="First"
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEditing(false); }}
          className="text-xs rounded border border-gray-300 px-1.5 py-0.5 w-20" />
      </div>
    );
  }
  const shown = member.preferred_first_name || member.preferred_last_name
    ? `${member.preferred_last_name || ''}${member.preferred_last_name && member.preferred_first_name ? ', ' : ''}${member.preferred_first_name || ''}`
    : '';
  return (
    <button type="button" onClick={() => setEditing(true)}
      className="text-xs text-gray-500 hover:text-blue-600 hover:underline" aria-label={`Edit preferred name for ${legalName(member)}`}>
      {shown || <span className="text-gray-400">—</span>}
    </button>
  );
}

function RecommendCell({ member, onSave }: { member: WardMember; onSave: (fields: { recommend_type: string; recommend_expires: string }) => void }) {
  const [editing, setEditing] = useState(false);
  const [type, setType] = useState(member.recommend_type || '');
  const [expires, setExpires] = useState((member.recommend_expires || '').slice(0, 7));

  if (editing) {
    const commit = () => {
      setEditing(false);
      if (type !== (member.recommend_type || '') || expires !== (member.recommend_expires || '').slice(0, 7)) {
        onSave({ recommend_type: type, recommend_expires: expires });
      }
    };
    return (
      <div className="flex gap-1"
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) commit(); }}>
        <select value={type} onChange={e => setType(e.target.value)}
          className="text-xs rounded border border-gray-300 px-1 py-0.5">
          <option value="">—</option>
          <option value="Endowed">Endowed</option>
          <option value="Limited">Limited</option>
        </select>
        <input type="month" value={expires} onChange={e => setExpires(e.target.value)}
          className="text-xs rounded border border-gray-300 px-1 py-0.5" />
      </div>
    );
  }
  const shown = member.recommend_type
    ? `${member.recommend_type}${member.recommend_expires ? ` · ${formatRecommendDate(member.recommend_expires)}` : ''}`
    : '';
  return (
    <button type="button" onClick={() => setEditing(true)}
      className="text-xs text-gray-500 hover:text-blue-600 hover:underline" aria-label={`Edit temple recommend for ${legalName(member)}`}>
      {shown || <span className="text-gray-400">—</span>}
    </button>
  );
}

function GenderCell({ member, onSave }: { member: WardMember; onSave: (v: string) => void }) {
  return (
    <select
      value={member.gender || ''}
      onChange={e => onSave(e.target.value)}
      aria-label={`Gender for ${legalName(member)}`}
      className="text-xs rounded border border-gray-200 px-1.5 py-0.5 bg-transparent hover:border-gray-300"
    >
      <option value="">—</option>
      <option value="M">M</option>
      <option value="F">F</option>
    </select>
  );
}

function CallingsCell({ callings }: { callings: MemberCalling[] }) {
  const names = callings.map(c => c.calling).join(', ');
  return (
    <span className="text-xs text-gray-600 max-w-[180px] truncate block" title={names || undefined}>
      {names || <span className="text-gray-400">—</span>}
    </span>
  );
}

interface GroupedRows {
  adults: WardMember[];
  youth: WardMember[];
  children: WardMember[];
  unknown: WardMember[];
}

type SortKey = 'name' | 'birth_date' | 'recommend' | 'gender' | 'calling' | 'sustained';

function SortHeader({ label, sortKey, current, asc, onSort, align = 'left', className }: {
  label: string; sortKey: SortKey; current: SortKey; asc: boolean;
  onSort: (k: SortKey) => void; align?: 'left' | 'center'; className?: string;
}) {
  const active = current === sortKey;
  return (
    <th className={`${align === 'center' ? 'text-center' : 'text-left'} px-4 py-2 font-medium text-gray-600 ${className || ''}`}>
      <button type="button" onClick={() => onSort(sortKey)} className="hover:text-gray-900 inline-flex items-center gap-1">
        {label}
        <span className="text-gray-500">{active ? (asc ? '▲' : '▼') : '↕'}</span>
      </button>
    </th>
  );
}

// Read-only ordinance badges synced from LCR; dates show on hover.
function OrdinancesCell({ member: m }: { member: WardMember }) {
  // Patriarchal blessing comes from LCR's Patriarchal Blessing Status report via the nightly sync.
  const pb = m.pb_status === 'Received'
    ? <span title="Patriarchal blessing received (from LCR)" className="text-xs rounded px-1.5 py-0.5 whitespace-nowrap bg-gray-100 text-gray-700">PB</span>
    : null;
  if (m.baptized === null || m.baptized === undefined) return <div className="flex flex-wrap gap-1 items-center"><span className="text-gray-400 text-xs">—</span>{pb}</div>;
  const badge = (label: string, title: string, cls: string) => (
    <span key={label} title={title} className={`text-xs rounded px-1.5 py-0.5 whitespace-nowrap ${cls}`}>{label}</span>
  );
  const on = 'bg-gray-100 text-gray-700';
  const badges = [];
  if (m.baptized) badges.push(badge('Bapt', `Baptized${m.baptism_date ? ` ${m.baptism_date}` : ''}`, on));
  else badges.push(badge('Not baptized', 'No baptism on record in LCR', 'bg-red-50 text-red-600'));
  if (m.priesthood_office) badges.push(badge(m.priesthood_office, `Ordained ${m.priesthood_office}${m.ordination_date ? ` ${m.ordination_date}` : ''}`, on));
  if (m.endowed) badges.push(badge('Endowed', `Endowed${m.endowment_date ? ` ${m.endowment_date}` : ''}`, on));
  if (m.sealed_to_spouse) badges.push(badge('Sealed', `Sealed to spouse${m.sealing_date ? ` ${m.sealing_date}` : ''}`, on));
  return <div className="flex flex-wrap gap-1 items-center">{badges}{pb}</div>;
}

function MemberSection({ title, members, isAdmin, onSavePhone, onToggleActive, onDelete, onToggleExclude, onSaveBirthDate, onSaveGender, onSaveName, onSavePreferredName, onToggleOutOfWard, onSaveRecommend, lcrCallingsByMember, sortKey, sortAsc, onSort, showRecommend = true }: {
  title: string;
  members: WardMember[];
  isAdmin: boolean;
  onSavePhone: (m: WardMember, v: string) => void;
  onToggleActive: (m: WardMember) => void;
  onDelete: (m: WardMember) => void;
  onToggleExclude: (m: WardMember, field: 'exclude_speakers' | 'exclude_prayers') => void;
  onSaveBirthDate: (m: WardMember, v: string) => void;
  onSaveGender: (m: WardMember, v: string) => void;
  onSaveName: (m: WardMember, fields: { first_name: string; last_name: string }) => void;
  onSavePreferredName: (m: WardMember, fields: { preferred_first_name: string; preferred_last_name: string }) => void;
  onToggleOutOfWard: (m: WardMember) => void;
  onSaveRecommend: (m: WardMember, fields: { recommend_type: string; recommend_expires: string }) => void;
  lcrCallingsByMember: Map<number, MemberCalling[]>;
  sortKey: SortKey;
  sortAsc: boolean;
  onSort: (k: SortKey) => void;
  showRecommend?: boolean;
}) {
  if (members.length === 0) return null;
  return (
    <div className="mb-6">
      <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide px-1 mb-2">
        {title} <span className="font-normal normal-case text-gray-500">({members.length})</span>
      </h2>
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <table className="cards-sm w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <SortHeader label="Name" sortKey="name" current={sortKey} asc={sortAsc} onSort={onSort} />
              <th className="text-left px-4 py-2 font-medium text-gray-600 w-36">Preferred Name</th>
              <SortHeader label="Birth Date" sortKey="birth_date" current={sortKey} asc={sortAsc} onSort={onSort} className="w-28" />
              {showRecommend && <SortHeader label="Temple Recommend" sortKey="recommend" current={sortKey} asc={sortAsc} onSort={onSort} className="w-40" />}
              <SortHeader label="Gender" sortKey="gender" current={sortKey} asc={sortAsc} onSort={onSort} align="center" className="w-16" />
              <th className="text-left px-4 py-2 font-medium text-gray-600 w-32" title="From LCR, unless an admin added one in the hub">Phone</th>
              <th className="text-left px-4 py-2 font-medium text-gray-600 w-40" title="Synced from LCR; hover a badge for its date">Ordinances</th>
              <th className="text-center px-4 py-2 font-medium text-gray-600 w-24">Status</th>
              <th className="text-center px-4 py-2 font-medium text-gray-600 w-28">Speakers</th>
              <th className="text-center px-4 py-2 font-medium text-gray-600 w-28">Prayers</th>
              <SortHeader label="Callings" sortKey="calling" current={sortKey} asc={sortAsc} onSort={onSort} className="w-44" />
              <SortHeader label="Sustained" sortKey="sustained" current={sortKey} asc={sortAsc} onSort={onSort} className="w-28" />
              <th className="text-right px-4 py-2 font-medium text-gray-600 w-32">Actions</th>
            </tr>
          </thead>
          <tbody>
            {members.map(m => {
              const memberLcrCallings = lcrCallingsByMember.get(m.id) || [];
              const sustained = maxSustainedDate(memberLcrCallings);
              return (
              <tr key={m.id} className={`border-b border-gray-50 hover:bg-gray-50 ${!m.active ? 'opacity-60' : ''}`}>
                <td className="px-4 py-2 font-medium text-gray-900">
                  <NameCell member={m} onSave={fields => onSaveName(m, fields)} />
                  <AgeTag birthDate={m.birth_date} />
                  {!!m.out_of_ward && (
                    <span title="Attends here, but their membership record is in another ward. Informational only."
                      className="text-xs bg-amber-100 text-amber-700 rounded-full px-2 py-0.5 ml-1.5 align-middle">Records elsewhere</span>
                  )}
                </td>
                <td className="px-4 py-2">
                  <PreferredNameCell member={m} onSave={fields => onSavePreferredName(m, fields)} />
                </td>
                <td className="px-4 py-2">
                  <BirthDateCell member={m} onSave={v => onSaveBirthDate(m, v)} />
                </td>
                {showRecommend && (
                  <td className="px-4 py-2">
                    <RecommendCell member={m} onSave={fields => onSaveRecommend(m, fields)} />
                  </td>
                )}
                <td className="px-4 py-2 text-center">
                  <GenderCell member={m} onSave={v => onSaveGender(m, v)} />
                </td>
                <td className="px-4 py-2">
                  <PhoneCell member={m} isAdmin={isAdmin} onSave={v => onSavePhone(m, v)} />
                </td>
                <td className="px-4 py-2">
                  <OrdinancesCell member={m} />
                </td>
                <td className="px-4 py-2 text-center">
                  {m.active ? (
                    <span className="text-xs bg-green-100 text-green-700 rounded-full px-2 py-0.5">In Ward</span>
                  ) : (
                    <span className="text-xs bg-gray-100 text-gray-500 rounded-full px-2 py-0.5">Removed</span>
                  )}
                </td>
                <td className="px-4 py-2 text-center">
                  <button type="button" onClick={() => onToggleExclude(m, 'exclude_speakers')}
                    aria-label={`Toggle speaker eligibility for ${legalName(m)}`}
                    className={`text-xs px-2 py-0.5 rounded-full min-h-[28px] ${m.exclude_speakers ? 'bg-red-100 text-red-600 hover:bg-red-200' : 'bg-green-100 text-green-700 hover:bg-green-200'}`}>
                    {m.exclude_speakers ? 'Excluded' : 'Included'}
                  </button>
                </td>
                <td className="px-4 py-2 text-center">
                  <button type="button" onClick={() => onToggleExclude(m, 'exclude_prayers')}
                    aria-label={`Toggle prayer eligibility for ${legalName(m)}`}
                    className={`text-xs px-2 py-0.5 rounded-full min-h-[28px] ${m.exclude_prayers ? 'bg-red-100 text-red-600 hover:bg-red-200' : 'bg-green-100 text-green-700 hover:bg-green-200'}`}>
                    {m.exclude_prayers ? 'Excluded' : 'Included'}
                  </button>
                </td>
                <td className="px-4 py-2">
                  <CallingsCell callings={memberLcrCallings} />
                </td>
                <td className="px-4 py-2 text-xs text-gray-500">
                  {sustained || <span className="text-gray-400">—</span>}
                </td>
                <td className="px-4 py-2 text-right space-x-2">
                  <button onClick={() => onToggleOutOfWard(m)}
                    title="Informational flag only — does not remove them from ward lists or affect Speakers/Prayers eligibility."
                    className="text-xs px-2 py-1 rounded text-amber-600 hover:bg-amber-50">
                    {m.out_of_ward ? 'Clear "records elsewhere" flag' : 'Flag: records elsewhere'}
                  </button>
                  <button onClick={() => onToggleActive(m)}
                    title="Removes them from the active ward roster and hides them from Speakers/Prayers, but keeps their history."
                    className={`text-xs px-2 py-1 rounded ${m.active
                      ? 'text-orange-600 hover:bg-orange-50'
                      : 'text-green-600 hover:bg-green-50'}`}>
                    {m.active ? 'Remove from ward' : 'Add back to ward'}
                  </button>
                  {!m.active && (
                    <button onClick={() => onDelete(m)}
                      className="text-xs px-2 py-1 rounded text-red-600 hover:bg-red-50">
                      Delete
                    </button>
                  )}
                </td>
              </tr>
            );})}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function WardMembers() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { rows, create, update, remove, refetch } = useTable<WardMember>('ward-members');
  const queryClient = useQueryClient();
  const { rows: lcrCallings } = useTable<MemberCalling>('member-callings');
  const { rows: reviewFlags, remove: removeReviewFlag } = useTable<RosterReviewFlag>('roster-review-flags');
  const [filter, setFilter] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [newLast, setNewLast] = useState('');
  const [newFirst, setNewFirst] = useState('');
  const [saving, setSaving] = useState(false);

  const lcrCallingsByMember = useMemo(() => {
    const m = new Map<number, MemberCalling[]>();
    for (const c of lcrCallings) {
      const list = m.get(c.ward_member_id) || [];
      list.push(c);
      m.set(c.ward_member_id, list);
    }
    return m;
  }, [lcrCallings]);

  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const handleSort = useCallback((key: SortKey) => {
    if (sortKey === key) setSortAsc(a => !a);
    else { setSortKey(key); setSortAsc(true); }
  }, [sortKey]);

  // Value used to sort by the given key — null sorts to the bottom regardless of direction.
  const sortValue = useCallback((m: WardMember, key: SortKey): string | null => {
    const lcr = lcrCallingsByMember.get(m.id) || [];
    switch (key) {
      case 'name': return legalName(m);
      case 'birth_date': return m.birth_date || null;
      case 'recommend': return m.recommend_expires || null;
      case 'gender': return m.gender || null;
      case 'calling': return lcr.map(c => c.calling).join(', ') || null;
      case 'sustained': return maxSustainedDate(lcr);
    }
  }, [lcrCallingsByMember]);

  const filtered = useMemo(() => {
    const q = filter.toLowerCase().trim();
    return rows
      .filter(r => showInactive || r.active)
      .filter(r => !q || legalName(r).toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.active !== b.active) return b.active - a.active;
        const va = sortValue(a, sortKey);
        const vb = sortValue(b, sortKey);
        if (va !== vb) {
          if (va === null) return 1;
          if (vb === null) return -1;
          const cmp = va.localeCompare(vb);
          if (cmp !== 0) return sortAsc ? cmp : -cmp;
        }
        return legalName(a).localeCompare(legalName(b));
      });
  }, [rows, filter, showInactive, sortKey, sortAsc, sortValue]);

  const grouped = useMemo<GroupedRows>(() => {
    const groups: GroupedRows = { adults: [], youth: [], children: [], unknown: [] };
    for (const m of filtered) {
      const g = ageGroup(m.birth_date);
      (g === 'adult' ? groups.adults : g === 'youth' ? groups.youth : g === 'child' ? groups.children : groups.unknown).push(m);
    }
    return groups;
  }, [filtered]);

  const activeCount = useMemo(() => rows.filter(r => r.active).length, [rows]);
  const inactiveCount = rows.length - activeCount;

  const handleAdd = useCallback(async () => {
    const last = newLast.trim();
    const first = newFirst.trim();
    if (!last || saving) return;
    if (rows.some(r => r.last_name.toLowerCase() === last.toLowerCase() && r.first_name.toLowerCase() === first.toLowerCase())) {
      toast.error('This member already exists.');
      return;
    }
    setSaving(true);
    try {
      await create({ last_name: last, first_name: first, active: 1 } as unknown as Record<string, unknown>);
      setNewLast('');
      setNewFirst('');
      setAdding(false);
    } finally {
      setSaving(false);
    }
  }, [newLast, newFirst, saving, rows, create]);

  const toggleActive = useCallback((m: WardMember) => {
    update(m.id, { active: m.active ? 0 : 1 } as unknown as Record<string, unknown>);
  }, [update]);

  const toggleExclude = useCallback((m: WardMember, field: 'exclude_speakers' | 'exclude_prayers') => {
    update(m.id, { [field]: m[field] ? 0 : 1 } as unknown as Record<string, unknown>);
  }, [update]);

  const savePhone = useCallback((m: WardMember, v: string) => {
    update(m.id, { manual_phone: v || null, phone_kept_over: null } as unknown as Record<string, unknown>);
  }, [update]);
  // An admin's number and a different one LCR now has: keep the admin's, or switch to LCR's.
  const phoneConflicts = useMemo(() => isAdmin ? rows.filter(r => r.active && phoneConflict(r)) : [], [rows, isAdmin]);
  const keepHubPhone = (m: WardMember) => update(m.id, { phone_kept_over: m.phone } as unknown as Record<string, unknown>);
  const switchToLcrPhone = (m: WardMember) => update(m.id, { manual_phone: null, phone_kept_over: null } as unknown as Record<string, unknown>);

  const saveBirthDate = useCallback((m: WardMember, v: string) => {
    update(m.id, { birth_date: v } as unknown as Record<string, unknown>);
  }, [update]);

  const saveGender = useCallback((m: WardMember, v: string) => {
    update(m.id, { gender: v } as unknown as Record<string, unknown>);
  }, [update]);

  const saveName = useCallback((m: WardMember, fields: { first_name: string; last_name: string }) => {
    update(m.id, fields as unknown as Record<string, unknown>);
  }, [update]);

  const savePreferredName = useCallback((m: WardMember, fields: { preferred_first_name: string; preferred_last_name: string }) => {
    update(m.id, fields as unknown as Record<string, unknown>);
  }, [update]);

  const toggleOutOfWard = useCallback((m: WardMember) => {
    update(m.id, { out_of_ward: m.out_of_ward ? 0 : 1 } as unknown as Record<string, unknown>);
  }, [update]);

  // Interviews show the member's recommend, so refresh them after a change.
  const saveRecommend = useCallback(async (m: WardMember, fields: { recommend_type: string; recommend_expires: string }) => {
    await update(m.id, fields as unknown as Record<string, unknown>);
    queryClient.invalidateQueries({ queryKey: ['interview-pipeline'] });
  }, [update, queryClient]);

  const confirm = useConfirm();
  const handleDelete = useCallback(async (m: WardMember) => {
    if (await confirm({ message: `Permanently delete ${legalName(m)}? This cannot be undone.` })) remove(m.id);
  }, [remove, confirm]);

  const reviewFlagMembers = useMemo(() => {
    return reviewFlags
      .map(f => ({ flag: f, member: rows.find(r => r.id === f.ward_member_id) }))
      .filter((x): x is { flag: RosterReviewFlag; member: WardMember } => !!x.member);
  }, [reviewFlags, rows]);

  const handleFlagOutOfWard = useCallback((flag: RosterReviewFlag, m: WardMember) => {
    toggleOutOfWard(m);
    removeReviewFlag(flag.id);
  }, [toggleOutOfWard, removeReviewFlag]);

  const handleRemoveFromWardReview = useCallback((flag: RosterReviewFlag, m: WardMember) => {
    toggleActive(m);
    removeReviewFlag(flag.id);
  }, [toggleActive, removeReviewFlag]);

  const handleDismissFlag = useCallback((flag: RosterReviewFlag) => {
    removeReviewFlag(flag.id);
  }, [removeReviewFlag]);

  const sectionProps = {
    onToggleActive: toggleActive, onDelete: handleDelete, onToggleExclude: toggleExclude,
    onSaveBirthDate: saveBirthDate, onSaveGender: saveGender, onSaveName: saveName,
    onSavePreferredName: savePreferredName, onToggleOutOfWard: toggleOutOfWard, onSaveRecommend: saveRecommend,
    lcrCallingsByMember, isAdmin, onSavePhone: savePhone,
    sortKey, sortAsc, onSort: handleSort,
  };

  return (
    <div>
      {importing && (
        <WardMemberImport
          roster={rows}
          onClose={() => setImporting(false)}
          onImported={refetch}
        />
      )}
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold text-gray-900">Ward Members</h1>
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-500">{activeCount} in ward{inactiveCount > 0 && `, ${inactiveCount} removed`}</span>
          {isAdmin && (
            <button onClick={() => setImporting(true)}
              className="btn btn-secondary btn-sm">
              Import CSV
            </button>
          )}
          <button onClick={() => setAdding(true)}
            className="btn btn-primary btn-sm">
            + Add Member
          </button>
        </div>
      </div>

      {phoneConflicts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
          <p className="text-sm font-medium text-amber-800 mb-2">
            LCR now has a different phone number than the one added in the hub ({phoneConflicts.length}). Choose which to keep:
          </p>
          <div className="space-y-1.5">
            {phoneConflicts.map(m => (
              <div key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="flex-1 min-w-[10rem] text-gray-800">{legalName(m)}</span>
                <button type="button" onClick={() => keepHubPhone(m)} className="text-xs px-2 py-1 rounded text-amber-800 hover:bg-amber-100">
                  Keep hub number {m.manual_phone}
                </button>
                <button type="button" onClick={() => switchToLcrPhone(m)} className="text-xs px-2 py-1 rounded text-blue-700 hover:bg-blue-50">
                  Use LCR number {m.phone}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {reviewFlagMembers.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
          <p className="text-sm font-medium text-amber-800 mb-2">
            Not found in LCR's Member Directory ({reviewFlagMembers.length}) — records elsewhere, moved, or a name mismatch?
          </p>
          <div className="space-y-1.5">
            {reviewFlagMembers.map(({ flag, member }) => (
              <div key={flag.id} className="flex items-center gap-3 text-sm">
                <span className="flex-1 text-gray-800">{legalName(member)}</span>
                <button type="button" onClick={() => handleFlagOutOfWard(flag, member)}
                  className="text-xs px-2 py-1 rounded text-amber-700 hover:bg-amber-100">
                  Flag: records elsewhere
                </button>
                <button type="button" onClick={() => handleRemoveFromWardReview(flag, member)}
                  className="text-xs px-2 py-1 rounded text-orange-600 hover:bg-orange-100">
                  Remove from ward
                </button>
                <button type="button" onClick={() => handleDismissFlag(flag)}
                  className="text-xs px-2 py-1 rounded text-gray-500 hover:bg-gray-100">
                  Dismiss
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-3 mb-4">
        <input value={filter} onChange={e => setFilter(e.target.value)}
          placeholder="Search by name..."
          className="rounded-md border border-gray-300 px-3 py-2 text-sm flex-1 max-w-sm" />
        <label className="flex items-center gap-1.5 text-sm text-gray-600 cursor-pointer select-none">
          <input type="checkbox" checked={showInactive} onChange={e => setShowInactive(e.target.checked)}
            className="rounded border-gray-300" />
          Show removed ({inactiveCount})
        </label>
      </div>

      {adding && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-4 flex items-center gap-2">
          <input value={newLast} onChange={e => setNewLast(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
            placeholder="Last name"
            autoFocus
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm w-36" />
          <input value={newFirst} onChange={e => setNewFirst(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
            placeholder="First name"
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm w-36" />
          <button onClick={handleAdd} disabled={saving || !newLast.trim()}
            className="btn btn-primary btn-sm">
            {saving ? 'Adding...' : 'Add'}
          </button>
          <button onClick={() => { setAdding(false); setNewLast(''); setNewFirst(''); }}
            className="text-gray-500 hover:text-gray-700 text-sm">Cancel</button>
        </div>
      )}

      <MemberSection title="Adults" members={grouped.adults} {...sectionProps} />
      <MemberSection title="Youth" members={grouped.youth} {...sectionProps} />
      <MemberSection title="Children" members={grouped.children} {...sectionProps} showRecommend={false} />
      <MemberSection title="No Birth Date" members={grouped.unknown} {...sectionProps} />

      <p className="text-xs text-gray-500 mt-2">
        "Remove from ward" takes them off the active roster — hides them from Speakers &amp; Prayers, but preserves their history.
        "Flag: records elsewhere" is unrelated — it just marks someone who attends here but whose membership record is in another ward. It's informational only and doesn't remove them from anything.
        Age groups: children (&lt;12 this year), youth (12–17 this year), adults (18+ this year).
        Callings shown here are LCR's own record — for the bishopric's tracked calling workflow (discussion, release, etc.), see Calling Pipeline and All Callings.
      </p>
    </div>
  );
}
