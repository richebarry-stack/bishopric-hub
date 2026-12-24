import { useState, useMemo, useRef, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTable } from '../lib/useTable';
import { api } from '../lib/api';
import type { CallingPipeline as CallingType, User, CallingPipelineHistoryEntry, WardMember, MemberCalling } from '../lib/api';
import { handbookOrganization } from '../lib/callingGroups';
import Modal from '../components/Modal';
import MemberNameInput from '../components/MemberNameInput';
import CallingNameInput from '../components/CallingNameInput';
import StatusBadge from '../components/StatusBadge';
import { Select, Checkbox, Textarea } from '../components/FormFields';
import { CALLING_STATUSES as ALL_CALLING_STATUSES, CALLING_STATUS_COLORS, CALLING_TYPE_STATUSES, RELEASE_TYPE_STATUSES, ORGANIZATIONS, PULPIT_STATUSES, YOUTH_ONLY_STATUSES, EQ_ONLY_STATUSES } from '../lib/constants';
import { renderRichText, stripBold } from '../lib/richText';
import LastEdited from '../components/LastEdited';
import { useConfirm } from '../components/ConfirmDialog';
import { NotOnWardListSection, NotOnWardListItem } from '../components/NotOnWardList';
import { buildNameIndex, matchMember, normalizeNameKey, closestMember } from '../lib/nameMatch';
import { displayName } from '../lib/displayName';
import { toast } from '../lib/toast';
import { isYouthEntry, isYouthCallingName } from '../../shared/youthCallings';
import { isEldersQuorumHandled } from '../../shared/eqCallings';
import { findDuplicates } from '../../shared/pipelineDuplicates';
import { LCR_RELEASED, suggestionLabel } from '../../shared/lcrSuggestion';
import NewPresidencyModal from '../components/NewPresidencyModal';

// Entries in these statuses are done, so a misspelled name on them is left alone.
const FINISHED_STATUSES = new Set(['7. Set apart', '8. Calling complete', '12. Released', '13. Release complete', '14. Declined']);
/** LCR is fully up to date for these, so the bishopric clears them out. */
const COMPLETE_STATUSES = new Set(['8. Calling complete', '13. Release complete']);

function ageToday(birthDate: string | null | undefined): number | null {
  if (!birthDate) return null;
  const bd = new Date(birthDate.slice(0, 10) + 'T12:00:00');
  if (isNaN(bd.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - bd.getFullYear();
  const m = today.getMonth() - bd.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < bd.getDate())) age--;
  return age;
}
const NOW = Date.now();

const OTHER = '__other__';

// Dropdown of the bishop and counselors, with "Other…" for typing anyone else.
// An existing entry whose name isn't in the list opens in "Other…" so it's kept.
function AssignedToField({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  const [otherMode, setOtherMode] = useState(false);
  const isOther = otherMode || (!!value && !options.includes(value));
  return (
    <label className="block">
      <span className="text-sm font-medium text-gray-700">Assigned To</span>
      <select
        value={isOther ? OTHER : value}
        onChange={e => {
          const v = e.target.value;
          if (v === OTHER) { setOtherMode(true); onChange(''); }
          else { setOtherMode(false); onChange(v); }
        }}
        className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 bg-white"
      >
        <option value="">Unassigned</option>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
        <option value={OTHER}>Other…</option>
      </select>
      {isOther && (
        <input
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder="Type a name…"
          autoFocus={otherMode}
          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        />
      )}
    </label>
  );
}

// Member field with a "B" button that bolds the currently selected portion (markdown **...**).
function MemberInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const applyBold = () => {
    const el = ref.current;
    if (!el) return;
    const s = el.selectionStart ?? 0;
    const e = el.selectionEnd ?? 0;
    if (s === e) return; // nothing selected
    const before = value.slice(0, s), sel = value.slice(s, e), after = value.slice(e);
    const next = sel.length >= 4 && sel.startsWith('**') && sel.endsWith('**')
      ? before + sel.slice(2, -2) + after   // toggle off
      : before + '**' + sel + '**' + after; // toggle on
    onChange(next);
  };
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-sm font-medium text-gray-700">Member <span className="text-xs font-normal text-gray-500">(select text + B to bold)</span></span>
        {/* onMouseDown preventDefault keeps the input's text selection from clearing on button click */}
        <button type="button" onMouseDown={e => e.preventDefault()} onClick={applyBold}
          className="text-xs px-2 py-0.5 border border-gray-300 rounded hover:bg-gray-50 font-bold">B</button>
      </div>
      <MemberNameInput
        inputRef={ref}
        value={value}
        onChange={onChange}
        minAge={8}
        className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
      />
      {value.includes('**') && (
        <p className="text-xs text-gray-500 mt-0.5">Preview: <span className="text-gray-600">{renderRichText(value)}</span></p>
      )}
    </div>
  );
}

function historyTimestamp(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function HistoryList({ entries }: { entries: CallingPipelineHistoryEntry[] }) {
  const [open, setOpen] = useState(false);
  if (entries.length === 0) return null;
  // One row per changed field per save — group by timestamp+editor so a single save
  // that touched several fields (e.g. status + a checkbox) reads as one entry.
  const groups: { changed_by: string; changed_at: string; fields: CallingPipelineHistoryEntry[] }[] = [];
  for (const e of entries) {
    const last = groups[groups.length - 1];
    if (last && last.changed_by === e.changed_by && last.changed_at === e.changed_at) last.fields.push(e);
    else groups.push({ changed_by: e.changed_by, changed_at: e.changed_at, fields: [e] });
  }
  return (
    <div className="border-t border-gray-100 pt-2">
      <button type="button" onClick={() => setOpen(o => !o)} className="text-xs text-gray-500 hover:text-gray-700 font-medium">
        History ({entries.length}) {open ? '▲' : '▼'}
      </button>
      {open && (
        <ul className="mt-2 space-y-2 max-h-48 overflow-y-auto">
          {groups.map((g, i) => (
            <li key={i} className="text-xs text-gray-600">
              <span className="text-gray-500">{historyTimestamp(g.changed_at)}</span> — <span className="font-medium">{g.changed_by}</span>
              <ul className="pl-3 list-disc list-inside text-gray-500">
                {g.fields.map(f => (
                  <li key={f.id}>
                    {f.old_value === null
                      ? <>Set <span className="font-medium text-gray-700">{f.field}</span> to "{f.new_value}"</>
                      : <><span className="font-medium text-gray-700">{f.field}</span>: "{f.old_value}" → "{f.new_value}"</>}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// An entry can carry an organization outside the handbook list (an older value) —
// keep it selectable instead of showing it blank.
function orgOptions(current: string | undefined): string[] {
  const v = (current || '').trim();
  return v && !ORGANIZATIONS.includes(v) ? [v, ...ORGANIZATIONS] : ORGANIZATIONS;
}

// The usual next step for each status (On hold, With stake, 4.5 and Declined are side paths).
const NEXT_STATUS: Record<'Calling' | 'Release', Record<string, string>> = {
  Calling: {
    '1. Discussion': '2. Pray about', '1.5 On hold': '2. Pray about', '2. Pray about': '3. Approved and assigned',
    '3. Approved and assigned': '4. Called & accepted', '3.5 With stake': '4. Called & accepted', '4. Called & accepted': '6. Sustained',
    '5. Call & accepted, handle in class/quorum': '6. Sustained', '6. Sustained': '7. Set apart',
  },
  Release: {
    '9. In release discussion': '2. Pray about', '1.5 On hold': '2. Pray about', '2. Pray about': '10. Need to release',
    '10. Need to release': '11. Need to thank at pulpit', '11. Need to thank at pulpit': '12. Released',
    '11.5 Release in class/quorum': '12. Released',
  },
};
/** Moving into these needs someone from the bishopric assigned. */
const NEEDS_ASSIGNEE = new Set(['3. Approved and assigned', '10. Need to release']);
// Youth quorum and class callings are sustained in the quorum or class, and released there,
// not in sacrament meeting (they're announced there once for awareness).
const YOUTH_NEXT: Record<string, string> = {
  '3. Approved and assigned': '5. Call & accepted, handle in class/quorum', '3.5 With stake': '5. Call & accepted, handle in class/quorum',
  '10. Need to release': '11.5 Release in class/quorum',
};
// Elders quorum callings (shared/eqCallings.ts): after praying about it the bishopric hands
// the call or release to the elders quorum, which extends, sustains, sets apart and releases.
const EQ_NEXT: Record<'Calling' | 'Release', Record<string, string>> = {
  Calling: {
    '2. Pray about': '5.5 With elders quorum', '3. Approved and assigned': '5.5 With elders quorum',
    '4. Called & accepted': '6. Sustained', '5.5 With elders quorum': '6. Sustained',
  },
  Release: {
    '2. Pray about': '11.7 Release in elders quorum', '10. Need to release': '11.7 Release in elders quorum',
    '11.7 Release in elders quorum': '12. Released',
  },
};
const nextStatus = (r: CallingType) => {
  const type = r.type === 'Release' ? 'Release' : 'Calling';
  return (isEldersQuorumHandled(r.calling, r.organization) && EQ_NEXT[type][r.status ?? ''])
    || (isYouthCallingName(r.calling, r.organization) && YOUTH_NEXT[r.status ?? '']) || NEXT_STATUS[type][r.status ?? ''];
};
/** "3. Approved and assigned" → "Approved and assigned". */
const statusLabel = (s: string) => s.replace(/^\d+(\.\d+)?\.?\s*/, '');
/** The LCR suggestion still waiting on this entry (one it has already reached doesn't count). */
const pendingLcr = (r: CallingType): string | null => {
  const s = r.lcr_suggested_status;
  if (!s) return null;
  if (s === LCR_RELEASED) return r.type === 'Release' ? null : s;
  return ALL_CALLING_STATUSES.indexOf(s) > ALL_CALLING_STATUSES.indexOf(r.status ?? '') ? s : null;
};

const EMPTY_NEW_CALL = { calling: '', organization: '' };
/** Calling entries: also release the person from a current calling. `pick` is the chosen LCR calling's index, or 'other'. */
/** A current calling the person being called is also released from, keyed by member-calling id (or 'other'). */
type ReleasePick = { calling: string; organization: string; findReplacement: boolean };

const EMPTY: Partial<CallingType> = {
  member: '', calling: '', status: '1. Discussion', assigned_to: '',
  sustain_recorded: 0, set_apart_recorded: 0, organization: '', type: 'Calling',
};

/**
 * The Calling Pipeline, or with `youth` the Youth Calling Pipeline: the same page, split
 * so entries for youth members (shared/youthCallings.ts) show only on the youth page.
 */
export default function CallingPipeline() {
  return <CallingPipelinePage />;
}

export function CallingPipelinePage({ youth = false }: { youth?: boolean }) {
  // Youth callings skip the pulpit steps; adult callings skip the class release step.
  const hiddenStatuses = youth ? new Set([...PULPIT_STATUSES, ...EQ_ONLY_STATUSES]) : YOUTH_ONLY_STATUSES;
  const pageStatuses = (list: string[]) => list.filter(s => !hiddenStatuses.has(s));
  const CALLING_STATUSES = pageStatuses(ALL_CALLING_STATUSES);
  const { rows: allRows, isLoading, create, update, remove } = useTable<CallingType>('calling-pipeline');
  const { rows: wardMembers } = useTable<WardMember>('ward-members');
  const activeMembers = useMemo(() => wardMembers.filter(m => m.active), [wardMembers]);
  const nameIndex = useMemo(() => buildNameIndex(activeMembers), [activeMembers]);
  const entryIsYouth = useCallback((r: Partial<CallingType>) => {
    const m = r.ward_member_id ? wardMembers.find(w => w.id === r.ward_member_id) : matchMember(nameIndex, stripBold(r.member || '').trim());
    return isYouthEntry(m, r.calling, new Date().toLocaleDateString('en-CA'), r.organization);
  }, [wardMembers, nameIndex]);
  const rows = useMemo(() => allRows.filter(r => entryIsYouth(r) === youth), [allRows, entryIsYouth, youth]);
  const { rows: memberCallings } = useTable<MemberCalling>('member-callings');
  // The same person with two open entries for the same calling (two calls or two releases).
  // Checked across adult and youth entries, so one on the other page still counts.
  const duplicates = useMemo(() => {
    const ids = findDuplicates(allRows.map(r => {
      const plain = stripBold(r.member || '').trim();
      const m = r.ward_member_id ? wardMembers.find(w => w.id === r.ward_member_id) : (plain ? matchMember(nameIndex, plain) : undefined);
      return { id: r.id, memberKey: m ? `m:${m.id}` : plain ? `n:${normalizeNameKey(plain)}` : '', calling: r.calling, type: r.type, status: r.status };
    }));
    const byId = new Map(allRows.map(r => [r.id, r]));
    return new Map([...ids].map(([id, others]) => [id, others.map(o => byId.get(o)!).filter(Boolean)]));
  }, [allRows, wardMembers, nameIndex]);
  const duplicateCount = useMemo(() => rows.filter(r => duplicates.has(r.id)).length, [rows, duplicates]);
  const confirmMatch = useConfirm();
  const { data: allUsers = [] } = useQuery<User[]>({ queryKey: ['users'], queryFn: () => fetch('/api/users').then(r => r.json()) });
  const ASSIGNABLE_ROLES = ['Bishop', 'First Counselor', 'Second Counselor'];
  const bishopricOptions = [...new Set(allUsers
    .filter(u => u.church_role && ASSIGNABLE_ROLES.includes(u.church_role))
    .sort((a, b) => ASSIGNABLE_ROLES.indexOf(a.church_role!) - ASSIGNABLE_ROLES.indexOf(b.church_role!) || a.name.localeCompare(b.name))
    .map(u => u.name))];
  const [editing, setEditing] = useState<Partial<CallingType> | null>(null);
  const [filter, setFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [groupBy, setGroupBy] = useState<'status' | 'org' | 'sustained' | 'timeline'>('status');
  const [orgStatusFilter, setOrgStatusFilter] = useState<Set<string>>(
    () => new Set(CALLING_STATUSES.filter(s => s !== '6. Sustained'))
  );
  const [saving, setSaving] = useState(false);
  const [presidencyOpen, setPresidencyOpen] = useState(false);
  // Optional new calling to start for the person on a Release entry (hub suggestion #39).
  // Not stored on the release itself — saving creates a separate Calling entry.
  const [newCall, setNewCall] = useState(EMPTY_NEW_CALL);
  // Release entries: also open the same calling for someone new.
  const [findReplacement, setFindReplacement] = useState(false);
  // Release entries: also give the person a new calling (reveals the New calling fields).
  const [giveNewCall, setGiveNewCall] = useState(false);
  const [releasePicks, setReleasePicks] = useState<Record<string, ReleasePick>>({});
  const closeEditor = () => { setEditing(null); setNewCall(EMPTY_NEW_CALL); setFindReplacement(false); setGiveNewCall(false); setReleasePicks({}); };
  const { data: history = [] } = useQuery({
    queryKey: ['calling-pipeline-history', editing?.id],
    queryFn: () => api.callingPipeline.history(editing!.id!),
    enabled: !!editing?.id,
  });

  const toggleOrgStatus = (s: string) =>
    setOrgStatusFilter(prev => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s); else next.add(s);
      return next;
    });

  const filtered = rows.filter(r => {
    if (statusFilter && r.status !== statusFilter) return false;
    if (filter) {
      const q = filter.toLowerCase();
      return stripBold(r.member).toLowerCase().includes(q) || r.calling?.toLowerCase().includes(q);
    }
    return true;
  });

  // Unfinished entries whose member name matches no active ward member, grouped by
  // the name as typed. Suggestions skip children under 8, like the Member field does.
  // The ward member on the open entry (linked id, else matched by name) and their current LCR callings.
  const editingMember = useMemo(() => {
    if (!editing) return undefined;
    if (editing.ward_member_id) return wardMembers.find(m => m.id === editing.ward_member_id);
    return matchMember(nameIndex, stripBold(editing.member || '').trim());
  }, [editing, wardMembers, nameIndex]);
  const editingMemberCallings = useMemo(
    () => editingMember ? memberCallings.filter(c => c.ward_member_id === editingMember.id) : [],
    [editingMember, memberCallings]);
  const unmatched = useMemo(() => {
    if (activeMembers.length === 0) return [];
    const suggestable = activeMembers.filter(m => { const a = ageToday(m.birth_date); return a === null || a >= 8; });
    const groups = new Map<string, { label: string; entries: CallingType[] }>();
    for (const r of rows) {
      if (FINISHED_STATUSES.has(r.status)) continue;
      const plain = stripBold(r.member || '').trim();
      if (!plain || matchMember(nameIndex, plain)) continue;
      const key = normalizeNameKey(plain);
      const g = groups.get(key) ?? { label: plain, entries: [] };
      g.entries.push(r);
      groups.set(key, g);
    }
    return [...groups.entries()]
      .map(([key, g]) => ({ key, ...g, suggestion: closestMember(suggestable, g.label) ?? null }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [rows, activeMembers, nameIndex]);
  const unmatchedShown = filter
    ? unmatched.filter(u => u.label.toLowerCase().includes(filter.toLowerCase()))
    : unmatched;

  // Rewrites the member name on the listed entries to the ward-list name (the form the
  // Member field saves when a suggestion is picked). A name that was all bold stays bold.
  const matchEntries = async (label: string, entries: CallingType[], member: WardMember) => {
    const newName = displayName(member);
    const n = entries.length;
    const ok = await confirmMatch({
      title: 'Match name',
      message: `Change "${label}" to "${newName}" on ${n} calling pipeline ${n === 1 ? 'entry' : 'entries'}?`,
      confirmLabel: 'Match',
      destructive: false,
    });
    if (!ok) return;
    try {
      for (const r of entries) {
        const allBold = /^\*\*[^*]+\*\*$/.test((r.member || '').trim());
        await update(r.id, { member: allBold ? `**${newName}**` : newName }, { silent: true });
      }
      toast.success(`Matched ${label} to ${newName}`);
    } catch {
      // useTable already shows the error toast.
    }
  };

  const handleSave = async () => {
    if (!editing || saving) return;
    setSaving(true);
    try {
      const data = { ...editing };
      delete (data as Record<string, unknown>).id;
      if (editing.id) await update(editing.id, data as Record<string, unknown>);
      else await create(data as Record<string, unknown>);
      // A blank new calling still adds the person for consideration, like
      // "Add for calling consideration" on All Callings.
      if (editing.type === 'Release' && giveNewCall && stripBold(editing.member || '').trim()) {
        await create({
          member: editing.member || '',
          calling: newCall.calling.trim(),
          organization: newCall.organization,
          status: '1. Discussion',
          assigned_to: editing.assigned_to || '',
          sustain_recorded: 0,
          set_apart_recorded: 0,
          release_recorded: 0,
          type: 'Calling',
          ward_member_id: editing.ward_member_id ?? null,
        }, { silent: true });
        toast.success(newCall.calling.trim()
          ? `Also added a Calling entry for ${newCall.calling.trim()}`
          : `Also added ${stripBold(editing.member || '').trim()} for calling consideration`);
      }
      if (editing.type === 'Release' && findReplacement && (editing.calling || '').trim()) {
        // Same placeholder wording as "Consider for release" on All Callings.
        const who = stripBold(editing.member || '').trim();
        await create({
          member: '',
          notes: who ? `Replacement for ${who}` : '',
          calling: editing.calling,
          organization: editing.organization || '',
          status: '1. Discussion',
          assigned_to: '',
          sustain_recorded: 0,
          set_apart_recorded: 0,
          release_recorded: 0,
          type: 'Calling',
          ward_member_id: null,
        }, { silent: true });
        toast.success(`Also opened ${stripBold(editing.calling || '').trim()} for someone new`);
      }
      const picks = editing.type === 'Release' ? [] : Object.values(releasePicks).filter(rc => rc.calling.trim());
      for (const rc of picks) {
        const base = { status: '1. Discussion', sustain_recorded: 0, set_apart_recorded: 0, release_recorded: 0 };
        await create({
          ...base,
          member: editing.member || '',
          calling: rc.calling.trim(),
          organization: rc.organization,
          status: '9. In release discussion',
          assigned_to: editing.assigned_to || '',
          type: 'Release',
          ward_member_id: editing.ward_member_id ?? editingMember?.id ?? null,
        }, { silent: true });
        if (rc.findReplacement) {
          const who = stripBold(editing.member || '').trim();
          await create({
            ...base,
            member: '',
            notes: who ? `Replacement for ${who}` : '',
            calling: rc.calling.trim(),
            organization: rc.organization,
            assigned_to: '',
            type: 'Calling',
            ward_member_id: null,
          }, { silent: true });
        }
        toast.success(`Also added a release from ${rc.calling.trim()}${rc.findReplacement ? ' and an entry to find someone new' : ''}`);
      }
      // A youth entry still at Pray About stays listed on this page too.
      if (entryIsYouth(editing) !== youth && (youth || editing.status !== '2. Pray about')) {
        toast.info(youth ? 'Saved. It’s not a youth calling, so it’s on the Calling Pipeline page.' : 'Saved. It’s a youth calling, so it’s on the Youth Calling Pipeline page.');
      }
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  const ACTION_STATUSES = new Set(['3. Approved and assigned', '10. Need to release']);
  const actionRows = rows.filter(r => ACTION_STATUSES.has(r.status));
  // The Calling Pipeline's Pray About list also includes youth callings, so the bishopric
  // prays about every calling in one place; the youth page lists only its own.
  const prayAboutRows = (youth ? rows : allRows).filter(r => r.status === '2. Pray about');
  const callings = filtered.filter(r => r.type !== 'Release');
  const releases = filtered.filter(r => r.type === 'Release');

  const groupByStatus = (items: CallingType[]) => {
    const grouped = new Map<string, CallingType[]>();
    for (const r of items) {
      const status = r.status || 'Unknown';
      if (!grouped.has(status)) grouped.set(status, []);
      grouped.get(status)!.push(r);
    }
    return [...grouped.entries()].sort((a, b) => {
      const ia = ALL_CALLING_STATUSES.indexOf(a[0]);
      const ib = ALL_CALLING_STATUSES.indexOf(b[0]);
      return ia - ib;
    });
  };

  const groupByOrg = (items: CallingType[]) => {
    const grouped = new Map<string, CallingType[]>();
    for (const r of items) {
      const org = r.organization?.trim() || 'No Organization';
      if (!grouped.has(org)) grouped.set(org, []);
      grouped.get(org)!.push(r);
    }
    return [...grouped.entries()].sort((a, b) => {
      const ia = ORGANIZATIONS.indexOf(a[0]);
      const ib = ORGANIZATIONS.indexOf(b[0]);
      if (ia === -1 && ib === -1) return a[0].localeCompare(b[0]);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  };

  // Complete entries (LCR fully up to date) need no more tracking — clear them in one go.
  const completeRows = rows.filter(r => COMPLETE_STATUSES.has(r.status ?? ''));
  const deleteAllComplete = async () => {
    const n = completeRows.length;
    if (!await confirmMatch({
      title: 'Delete Complete entries',
      message: `Delete ${n} Complete ${n === 1 ? 'entry' : 'entries'}? LCR is already up to date for ${n === 1 ? 'it' : 'them'}, so nothing else is lost.`,
      confirmLabel: 'Delete',
    })) return;
    let deleted = 0;
    for (const r of completeRows) {
      try { await remove(r.id); deleted++; } catch { /* useTable shows the error */ }
    }
    if (deleted > 0) toast.success(`Deleted ${deleted} Complete ${deleted === 1 ? 'entry' : 'entries'}`);
  };

  const advance = (r: CallingType, status: string, assignee?: string) =>
    update(r.id, assignee !== undefined ? { status, assigned_to: assignee } : { status });
  // LCR review suggests statuses; nothing moves until someone accepts it here.
  const acceptLcr = async (r: CallingType) => {
    const s = pendingLcr(r);
    if (!s) return;
    if (s === LCR_RELEASED) {
      // Adds the release LCR shows; already recorded there, so it goes straight to Release complete.
      await create({
        member: r.member, calling: r.calling, organization: r.organization || '', type: 'Release', status: '12. Released',
        assigned_to: '', ward_member_id: r.ward_member_id ?? null, sustain_recorded: 0, set_apart_recorded: 0, release_recorded: 1,
      });
      await update(r.id, { lcr_suggested_status: null });
    } else {
      await update(r.id, { status: s, lcr_suggested_status: null });
    }
  };
  const dismissLcr = (r: CallingType) => update(r.id, { lcr_suggested_status: null, lcr_dismissed_status: r.lcr_suggested_status ?? null });
  const lcrPendingCount = rows.filter(r => pendingLcr(r)).length;
  const tableProps = { onEdit: setEditing, onDelete: remove, onAdvance: advance, assignees: bishopricOptions, duplicates, onAcceptLcr: acceptLcr, onDismissLcr: dismissLcr };

  const renderGrouped = (items: CallingType[]) =>
    groupByStatus(items).map(([status, rows]) => (
      <div key={status} className="mb-6">
        <h3 className="text-sm font-semibold text-gray-500 mb-2 flex items-center gap-2">
          <StatusBadge status={status} colors={CALLING_STATUS_COLORS} />
          <span>({rows.length})</span>
        </h3>
        <Table rows={rows} {...tableProps} />
      </div>
    ));

  const renderGroupedByOrg = (items: CallingType[]) =>
    groupByOrg(items).map(([org, rows]) => {
      const callingRows = rows.filter(r => r.type !== 'Release');
      const releaseRows = rows.filter(r => r.type === 'Release');
      return (
        <div key={org} className="mb-8">
          <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            <span className="bg-gray-100 text-gray-700 rounded px-2 py-0.5">{org}</span>
            <span className="text-gray-500">({rows.length})</span>
          </h3>
          {callingRows.length > 0 && (
            <div className="mb-3">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5 ml-1">Callings ({callingRows.length})</p>
              <Table rows={callingRows} {...tableProps} />
            </div>
          )}
          {releaseRows.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-red-400 uppercase tracking-wider mb-1.5 ml-1">Releases ({releaseRows.length})</p>
              <Table rows={releaseRows} {...tableProps} />
            </div>
          )}
        </div>
      );
    });

  // Restrict the Status dropdown to the stages that apply to the selected Type
  // (a calling runs 1-6/Declined, a release runs 7, Pray about, 8-10) — but keep an out-of-range
  // legacy status selectable rather than silently hiding it.
  const typeStatuses = pageStatuses((editing?.type || 'Calling') === 'Release' ? RELEASE_TYPE_STATUSES : CALLING_TYPE_STATUSES);
  const statusOptions = editing?.status && !typeStatuses.includes(editing.status) ? [editing.status, ...typeStatuses] : typeStatuses;

  return (
    <div>
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
        <h1 className="text-2xl font-bold text-gray-900">{youth ? 'Youth Calling Pipeline' : 'Calling Pipeline'}</h1>
        <div className="flex flex-wrap gap-2">
          {youth && (
            <button onClick={() => setPresidencyOpen(true)} className="border border-blue-600 text-blue-600 px-4 py-2 rounded-md text-sm font-medium hover:bg-blue-50">
              + New Presidency
            </button>
          )}
          <button onClick={() => setEditing({ ...EMPTY })} className="btn btn-primary">
            + New Calling / Release
          </button>
        </div>
      </div>
      <p className="text-sm text-gray-500 mb-4">
        {youth
          ? 'Callings for youth (from January of the year they turn 12 until 18), from initial discussion through sustaining, setting apart, and release. Adult callings are on the Calling Pipeline page.'
          : 'Track callings from initial discussion through sustaining, setting apart, and release. Callings for youth are on the Youth Calling Pipeline page.'}
      </p>

      {completeRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          <span>{completeRows.length} {completeRows.length === 1 ? 'entry is' : 'entries are'} Complete: set apart or released, and recorded in LCR. No more tracking is needed.</span>
          <button type="button" onClick={deleteAllComplete}
            className="rounded-md border border-red-300 bg-white px-3 py-1 text-sm text-red-600 hover:bg-red-50">
            Delete all Complete
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Search member or calling..."
          className="rounded-md border border-gray-300 px-3 py-2 text-sm flex-1" />
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm">
          <option value="">All statuses</option>
          {CALLING_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <div className="flex rounded-md border border-gray-300 overflow-hidden self-start sm:self-auto">
          {([['status', 'By Status'], ['org', 'By Org'], ['sustained', 'Needs Set Apart'], ['timeline', 'Timeline']] as const).map(([g, label]) => (
            <button key={g} onClick={() => setGroupBy(g)}
              className={`px-3 py-2 text-xs font-medium transition-colors border-r last:border-r-0 border-gray-300 ${
                groupBy === g ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
              }`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {groupBy === 'org' && (
        <div className="flex flex-wrap gap-1.5 mb-4">
          {CALLING_STATUSES.map(s => (
            <button key={s} onClick={() => toggleOrgStatus(s)}
              className={`text-xs px-2 py-1 rounded-full border transition-colors ${
                orgStatusFilter.has(s)
                  ? 'bg-blue-50 border-blue-300 text-blue-700'
                  : 'bg-white border-gray-200 text-gray-500 line-through'
              }`}>
              {s}
            </button>
          ))}
        </div>
      )}

      {!isLoading && lcrPendingCount > 0 && (
        <div className="mb-4 bg-sky-50 border border-sky-200 rounded-lg px-4 py-2.5 text-sm text-sky-800 flex items-center gap-2">
          <i className="ti ti-refresh-alert" aria-hidden="true" />
          <span>
            LCR shows {lcrPendingCount === 1 ? 'an update' : `${lcrPendingCount} updates`} for the pipeline.
            Look for the blue <strong>LCR</strong> tag on the entry, then <strong>Accept</strong> to move it or <strong>✕</strong> to dismiss.
          </span>
        </div>
      )}

      {!isLoading && duplicateCount > 0 && (
        <div className="mb-4 bg-orange-50 border border-orange-200 rounded-lg px-4 py-2.5 text-sm text-orange-800 flex items-center gap-2">
          <i className="ti ti-copy" aria-hidden="true" />
          <span>
            {duplicateCount} {duplicateCount === 1 ? 'entry looks' : 'entries look'} like a duplicate — the same person is in the pipeline more than once for the same calling or release.
            Look for the <strong>Duplicate</strong> tag, then delete or finish the extra one.
          </span>
        </div>
      )}

      {!isLoading && prayAboutRows.length > 0 && groupBy !== 'sustained' && groupBy !== 'timeline' && (
        <div className="mb-4 bg-violet-50 border border-violet-200 rounded-lg p-4">
          <h2 className="text-sm font-bold uppercase tracking-widest text-violet-700 mb-3">
            Pray About ({prayAboutRows.length})
          </h2>
          <Table rows={prayAboutRows} {...tableProps} initialSort="type" />
        </div>
      )}

      {!isLoading && actionRows.length > 0 && groupBy !== 'sustained' && groupBy !== 'timeline' && (
        <div className="mb-6 bg-amber-50 border border-amber-200 rounded-lg p-4">
          <h2 className="text-sm font-bold uppercase tracking-widest text-amber-700 mb-3">
            Needs Action ({actionRows.length})
          </h2>
          <Table rows={actionRows} {...tableProps} />
        </div>
      )}

      {isLoading ? (
        <p className="text-gray-500 text-sm">Loading...</p>
      ) : statusFilter ? (
        <Table rows={filtered} {...tableProps} />
      ) : groupBy === 'sustained' ? (() => {
          // The elders quorum presidency sets apart elders quorum callings, not the bishopric.
          const sustainedRows = filtered.filter(r => r.status === '6. Sustained' && !isEldersQuorumHandled(r.calling, r.organization));
          return (
            <>
              <h2 className="text-lg font-bold text-gray-800 mb-3 border-b border-gray-200 pb-2">Needs Set Apart ({sustainedRows.length})</h2>
              {sustainedRows.length === 0
                ? <p className="text-gray-500 text-sm">No sustained callings.</p>
                : renderGroupedByOrg(sustainedRows)}
            </>
          );
        })()
      : groupBy === 'timeline' ? (() => {
          const daysAgo = (ts: string) => {
            if (!ts) return null;
            const diff = Math.floor((NOW - new Date(ts).getTime()) / 86400000);
            return diff;
          };
          const MAX_DAYS = 60;
          return (
            <>
              <h2 className="text-lg font-bold text-gray-800 mb-1 border-b border-gray-200 pb-2">Time in Current Status</h2>
              <p className="text-xs text-gray-500 mb-4">Each bar shows days since last status update. Sorted oldest first within each status.</p>
              {groupByStatus(filtered).map(([status, items]) => {
                const sorted = [...items].sort((a, b) => (a.updated_at || '').localeCompare(b.updated_at || ''));
                return (
                  <div key={status} className="mb-6">
                    <h3 className="text-sm font-semibold text-gray-500 mb-2 flex items-center gap-2">
                      <StatusBadge status={status} colors={CALLING_STATUS_COLORS} />
                      <span>({items.length})</span>
                    </h3>
                    <div className="space-y-1.5">
                      {sorted.map(r => {
                        const days = daysAgo(r.updated_at);
                        const pct = days !== null ? Math.min(days / MAX_DAYS, 1) : 0;
                        const barColor = days === null ? 'bg-gray-200'
                          : days >= 30 ? 'bg-red-400'
                          : days >= 14 ? 'bg-amber-400'
                          : 'bg-green-400';
                        return (
                          <div key={r.id} className="flex items-center gap-3 cursor-pointer group" onClick={() => setEditing(r)}>
                            <div className="w-36 shrink-0 text-sm text-gray-700 truncate group-hover:text-blue-600">{r.member}</div>
                            <div className="flex-1 relative h-5 bg-gray-100 rounded overflow-hidden">
                              <div className={`h-full ${barColor} rounded transition-all`} style={{ width: `${pct * 100}%` }} />
                            </div>
                            <div className="w-16 text-right text-xs text-gray-500 shrink-0">
                              {days !== null ? `${days}d` : '—'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              <div className="flex items-center gap-4 mt-4 text-xs text-gray-500">
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-green-400 inline-block"/>0–13 days</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-amber-400 inline-block"/>14–29 days</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-red-400 inline-block"/>30+ days</span>
              </div>
            </>
          );
        })()
      : groupBy === 'org' ? (() => {
          const orgFiltered = filtered.filter(r => orgStatusFilter.has(r.status ?? ''));
          return (
            <>
              <h2 className="text-lg font-bold text-gray-800 mb-3 border-b border-gray-200 pb-2">By Organization ({orgFiltered.length})</h2>
              {renderGroupedByOrg(orgFiltered)}
            </>
          );
        })()
      : (
        <>
          <h2 className="text-lg font-bold text-gray-800 mb-3 border-b border-gray-200 pb-2">Callings ({callings.length})</h2>
          {renderGrouped(callings)}

          <h2 className="text-lg font-bold text-gray-800 mb-3 mt-8 border-b border-gray-200 pb-2">Releases ({releases.length})</h2>
          {renderGrouped(releases)}
        </>
      )}

      {!isLoading && (
        <div className="mt-8">
          <NotOnWardListSection count={unmatchedShown.length}
            intro="These unfinished entries have a member name that doesn't match anyone on the ward list, so they aren't linked to the person. Match a name to a ward member to fix its spelling, or tap an entry to edit it.">
            {unmatchedShown.map(u => (
              <NotOnWardListItem key={u.key} label={u.label} suggestion={u.suggestion} nameIndex={nameIndex} minAge={8}
                onMatch={m => matchEntries(u.label, u.entries, m)}>
                <div className="flex flex-wrap gap-1.5">
                  {u.entries.map(r => (
                    <button key={r.id} type="button" onClick={() => setEditing(r)}
                      className="text-xs bg-gray-50 border border-gray-200 rounded px-2 py-0.5 hover:bg-gray-100 text-left">
                      <span className="text-gray-700">{r.calling || (r.type === 'Release' ? 'Release' : 'Calling')}</span>
                      <span className="text-gray-500"> · {r.status}</span>
                    </button>
                  ))}
                </div>
              </NotOnWardListItem>
            ))}
          </NotOnWardListSection>
        </div>
      )}

      {youth && (
        <NewPresidencyModal open={presidencyOpen} onClose={() => setPresidencyOpen(false)} create={create}
          assignees={bishopricOptions} wardMembers={wardMembers} memberCallings={memberCallings} nameIndex={nameIndex} />
      )}

      <Modal open={!!editing} onClose={closeEditor} title={`${editing?.id ? 'Edit' : 'New'} ${editing?.type === 'Release' ? 'Release' : 'Calling'}`}>
        {editing && (
          <form onSubmit={e => { e.preventDefault(); handleSave(); }} className="space-y-2.5">
            {/* Calling or Release comes first and stands out — it changes the statuses and options below. */}
            <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 rounded-lg border border-gray-200 bg-gray-100 p-1 gap-1">
              {(['Calling', 'Release'] as const).map(t => {
                const on = (editing.type || 'Calling') === t;
                const onClass = t === 'Release' ? 'bg-red-600 text-white shadow' : 'bg-green-600 text-white shadow';
                return (
                  <button key={t} type="button" role="radio" aria-checked={on}
                    onClick={() => {
                      if (on) return;
                      const nextStatuses = pageStatuses(t === 'Release' ? RELEASE_TYPE_STATUSES : CALLING_TYPE_STATUSES);
                      const status = nextStatuses.includes(editing.status || '') ? editing.status : nextStatuses[0];
                      setEditing({ ...editing, type: t, status });
                    }}
                    className={`rounded-md py-1.5 text-sm font-semibold transition-colors ${on ? onClass : 'text-gray-600 hover:bg-white'}`}>
                    {t === 'Calling' ? 'Calling someone' : 'Releasing someone'}
                  </button>
                );
              })}
            </div>
            <MemberInput value={editing.member || ''} onChange={v => setEditing({ ...editing, member: v })} />
            {editing.type === 'Release' && editingMemberCallings.length > 0 && (
              // The member's current LCR callings, so the one they're released from is one click.
              <div className="rounded-md border border-red-200 bg-red-50/40 p-2.5">
                <p className="text-xs text-gray-600 mb-1.5">Current callings in LCR — pick the one to release from:</p>
                <div className="flex flex-wrap gap-1.5">
                  {editingMemberCallings.map(c => {
                    const on = stripBold(editing.calling || '').trim().toLowerCase() === c.calling.trim().toLowerCase();
                    return (
                      <button key={c.id} type="button" aria-pressed={on}
                        onClick={() => setEditing(e => e && { ...e, calling: c.calling, organization: handbookOrganization(c.calling, c.organization) })}
                        className={`text-sm px-2.5 py-1 rounded-full border transition-colors ${on
                          ? 'bg-red-600 border-red-600 text-white'
                          : 'bg-white border-gray-300 text-gray-700 hover:border-red-400 hover:text-red-700'}`}>
                        {c.calling}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {editing.type === 'Release' && editingMember && editingMemberCallings.length === 0 && (
              <p className="text-xs text-gray-500 -mt-1">LCR shows no current callings for {stripBold(editing.member || '').trim()}.</p>
            )}
            <CallingNameInput only={youth ? isYouthCallingName : undefined} label={editing.type === 'Release' ? 'Calling they are being released from' : 'Calling'} value={editing.calling || ''}
              onChange={v => setEditing(e => e && { ...e, calling: v })}
              onPick={org => setEditing(e => e && { ...e, organization: org })} />
            <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
              <Select label="Status" value={editing.status || ''} onChange={v => setEditing({ ...editing, status: v })} options={statusOptions} />
              <AssignedToField value={editing.assigned_to || ''} onChange={v => setEditing({ ...editing, assigned_to: v })} options={bishopricOptions} />
              <Select label="Organization" value={editing.organization || ''} onChange={v => setEditing({ ...editing, organization: v })} options={orgOptions(editing.organization)} />
            </div>
            {editing.type !== 'Release' && (() => {
              const who = stripBold(editing.member || '').trim() || 'this person';
              const toggle = (key: string, on: boolean, calling = '', organization = '') =>
                setReleasePicks(prev => {
                  const next = { ...prev };
                  if (on) next[key] = { calling, organization, findReplacement: false };
                  else delete next[key];
                  return next;
                });
              const patch = (key: string, p: Partial<ReleasePick>) =>
                setReleasePicks(prev => prev[key] ? { ...prev, [key]: { ...prev[key], ...p } } : prev);
              const replacementBox = (key: string) => releasePicks[key] && (
                <div className="ml-6">
                  <Checkbox label="and find someone new for it" checked={releasePicks[key].findReplacement}
                    onChange={v => patch(key, { findReplacement: v })} />
                </div>
              );
              return (
                <div className="rounded-md border border-green-200 bg-green-50/40 p-2.5 space-y-1.5">
                  {editingMemberCallings.map(c => {
                    const key = String(c.id);
                    const org = handbookOrganization(c.calling, c.organization);
                    return (
                      <div key={key} className="space-y-1">
                        <Checkbox label={`Also release ${who} from ${c.calling}`} checked={!!releasePicks[key]}
                          onChange={v => toggle(key, v, c.calling, org)} />
                        {replacementBox(key)}
                      </div>
                    );
                  })}
                  <Checkbox label={editingMemberCallings.length > 0 ? 'Also release from another calling' : `Also release ${who} from a current calling`}
                    checked={!!releasePicks.other} onChange={v => toggle('other', v)} />
                  {releasePicks.other && (
                    <div className="ml-6 space-y-1.5">
                      {editingMemberCallings.length === 0 && (
                        <p className="text-xs text-gray-500">
                          {editingMember ? `LCR shows no current callings for ${who}.` : 'Pick the member from the list above to see their LCR callings, or type the calling.'}
                        </p>
                      )}
                      <CallingNameInput only={youth ? isYouthCallingName : undefined} label="Calling to release from" value={releasePicks.other.calling}
                        onChange={v => patch('other', { calling: v })}
                        onPick={org => patch('other', { organization: org })} />
                      <Checkbox label="and find someone new for it" checked={releasePicks.other.findReplacement}
                        onChange={v => patch('other', { findReplacement: v })} />
                    </div>
                  )}
                </div>
              );
            })()}
            {editing.type === 'Release' && (
              <div className="rounded-md border border-red-200 bg-red-50/40 p-2.5 space-y-1.5">
                <Checkbox label="Also find someone new for this calling" checked={findReplacement}
                  onChange={setFindReplacement} />
                {findReplacement && (
                  <p className="text-xs text-gray-600 ml-6">
                    {(editing.calling || '').trim()
                      ? <>Adds <b>{stripBold(editing.calling || '')}</b> in 1. Discussion, with the note &ldquo;Replacement for {stripBold(editing.member || '') || '…'}&rdquo;.</>
                      : 'Fill in the calling above first.'}
                  </p>
                )}
                <Checkbox label={`Also give ${stripBold(editing.member || '').trim() || 'this person'} a new calling`} checked={giveNewCall}
                  onChange={setGiveNewCall} />
                {giveNewCall && (
                  <div className="ml-6 grid grid-cols-2 gap-x-3 gap-y-2.5">
                    <div className="col-span-2">
                      <CallingNameInput only={youth ? isYouthCallingName : undefined} label="New calling" value={newCall.calling}
                        onChange={v => setNewCall(n => ({ ...n, calling: v }))}
                        onPick={org => setNewCall(n => ({ ...n, organization: org }))} />
                    </div>
                    <Select label="New calling organization" value={newCall.organization}
                      onChange={v => setNewCall(n => ({ ...n, organization: v }))} options={orgOptions(newCall.organization)} />
                    <p className="col-span-2 text-xs text-gray-600">Leave the calling blank to add them for calling consideration without one picked yet.</p>
                  </div>
                )}
              </div>
            )}
            {(editing.type !== 'Release' || editing.status === '12. Released' || editing.status === '13. Release complete') && (
              <div className="flex flex-wrap gap-x-5 gap-y-1">
                {editing.type !== 'Release' && (
                  <>
                    <Checkbox label="Sustain recorded in LCR" checked={!!editing.sustain_recorded} onChange={v => setEditing({ ...editing, sustain_recorded: v ? 1 : 0 })} />
                    <Checkbox label="Setting apart recorded in LCR" checked={!!editing.set_apart_recorded} onChange={v => setEditing({ ...editing, set_apart_recorded: v ? 1 : 0 })} />
                  </>
                )}
                {(editing.status === '12. Released' || editing.status === '13. Release complete') && (
                  <Checkbox label="Release recorded in LCR" checked={!!editing.release_recorded} onChange={v => setEditing({ ...editing, release_recorded: v ? 1 : 0 })} />
                )}
              </div>
            )}
            <Textarea label="Notes" value={editing.notes || ''} onChange={v => setEditing({ ...editing, notes: v })} rows={2} />
            <LastEdited updatedBy={editing.updated_by} updatedAt={editing.updated_at} />
            {editing.id && <HistoryList entries={history} />}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={closeEditor} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cancel</button>
              <button type="submit" disabled={saving} className="btn btn-primary">Save</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

type SortKey = 'member' | 'calling' | 'type' | 'status' | 'assigned_to' | 'organization';

function Th({ col, label, sortKey, sortAsc, onSort }: {
  col: SortKey; label: string; sortKey: SortKey; sortAsc: boolean; onSort: (col: SortKey) => void;
}) {
  return (
    <th className="text-left px-3 py-2 font-medium text-gray-600 cursor-pointer select-none hover:text-gray-900 whitespace-nowrap"
      onClick={() => onSort(col)}>
      {label}
      <span className="ml-1 text-gray-500">{sortKey === col ? (sortAsc ? '↑' : '↓') : '↕'}</span>
    </th>
  );
}

function Table({ rows, onEdit, onDelete, onAdvance, assignees, duplicates, onAcceptLcr, onDismissLcr, initialSort = 'member' }: {
  onAcceptLcr?: (r: CallingType) => void;
  onDismissLcr?: (r: CallingType) => void;
  rows: CallingType[];
  /** Entry id → the other open entries for the same person, calling and type. */
  duplicates?: Map<number, CallingType[]>;
  /** Column the table starts sorted by; ties always fall back to member name. */
  initialSort?: SortKey;
  onEdit: (r: CallingType) => void;
  onDelete: (id: number) => void;
  onAdvance: (r: CallingType, status: string, assignee?: string) => void;
  assignees: string[];
}) {
  const confirm = useConfirm();
  // Row whose "next status" needs an assignee picked first.
  // Positioned against the window so the table's scroll box can't clip it.
  const [assigning, setAssigning] = useState<{ id: number; left: number; top: number } | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>(initialSort);
  const [sortAsc, setSortAsc] = useState(true);

  const handleSort = (key: SortKey) => {
    if (key === sortKey) setSortAsc(a => !a);
    else { setSortKey(key); setSortAsc(true); }
  };

  const sorted = useMemo(() => [...rows].sort((a, b) => {
    let av: string, bv: string;
    if (sortKey === 'status') {
      av = String(ALL_CALLING_STATUSES.indexOf(a.status ?? '')).padStart(3, '0');
      bv = String(ALL_CALLING_STATUSES.indexOf(b.status ?? '')).padStart(3, '0');
    } else {
      av = (a[sortKey] ?? '') as string;
      bv = (b[sortKey] ?? '') as string;
      if (sortKey === 'member') { av = stripBold(av); bv = stripBold(bv); }
    }
    const byKey = sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
    return byKey || stripBold(a.member || '').localeCompare(stripBold(b.member || ''));
  }), [rows, sortKey, sortAsc]);

  return (
    <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
      <table className="cards-sm w-full text-sm">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50">
            <Th col="member" label="Member" sortKey={sortKey} sortAsc={sortAsc} onSort={handleSort} />
            <Th col="calling" label="Calling" sortKey={sortKey} sortAsc={sortAsc} onSort={handleSort} />
            <Th col="type" label="Call/Release" sortKey={sortKey} sortAsc={sortAsc} onSort={handleSort} />
            <Th col="status" label="Status" sortKey={sortKey} sortAsc={sortAsc} onSort={handleSort} />
            <Th col="assigned_to" label="Assigned To" sortKey={sortKey} sortAsc={sortAsc} onSort={handleSort} />
            <Th col="organization" label="Org" sortKey={sortKey} sortAsc={sortAsc} onSort={handleSort} />
            <th className="text-left px-3 py-2 font-medium text-gray-600" title="Sustained / Set apart / Released recorded in LCR">LCR</th>
            <th className="px-3 py-2"></th>
          </tr>
        </thead>
        <tbody>
          {sorted.map(r => (
            <tr key={r.id} className="border-b border-gray-50 hover:bg-gray-50 cursor-pointer" onClick={() => onEdit(r)}>
              <td className="px-3 py-1.5 font-medium text-gray-900">
                {r.member?.trim() ? renderRichText(r.member) : <span className="text-gray-400 font-normal">—</span>}
                {(() => {
                  const others = duplicates?.get(r.id);
                  if (!others?.length) return null;
                  const where = others.map(o => statusLabel(o.status || '')).join(', ');
                  return (
                    <span className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 align-middle whitespace-nowrap"
                      title={`Also in the pipeline for this ${r.type === 'Release' ? 'release' : 'calling'}: ${where}`}>
                      <i className="ti ti-copy" aria-hidden="true" />Duplicate
                    </span>
                  );
                })()}
              </td>
              <td className="px-3 py-1.5 text-gray-700">
                {r.calling}
                {r.notes?.trim() && <p className="text-xs text-gray-500 leading-snug line-clamp-2 max-w-xs" title={r.notes}>{r.notes}</p>}
              </td>
              <td className="px-3 py-1.5">
                {r.type === 'Release'
                  ? <span className="text-xs font-semibold px-2 py-0.5 rounded bg-red-50 text-red-700">Release</span>
                  : <span className="text-xs font-semibold px-2 py-0.5 rounded bg-green-50 text-green-700">Call</span>}
              </td>
              <td className="px-3 py-1.5">
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <StatusBadge status={r.status} colors={CALLING_STATUS_COLORS} />
                  {(() => {
                    const lcr = pendingLcr(r);
                    if (!lcr || !onAcceptLcr) return null;
                    return (
                      <span className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 pl-1.5 text-xs text-sky-800"
                        title={lcr === LCR_RELEASED ? 'LCR shows this person released. Accept adds the Release entry.' : `LCR shows ${statusLabel(lcr)}. Accept moves this entry there.`}
                        onClick={e => e.stopPropagation()}>
                        <span className="font-semibold">LCR:</span> {suggestionLabel(lcr)}
                        <button type="button" onClick={() => onAcceptLcr(r)}
                          className="px-1.5 py-0.5 font-semibold bg-sky-600 text-white hover:bg-sky-700">Accept</button>
                        {onDismissLcr && (
                          <button type="button" onClick={() => onDismissLcr(r)} aria-label="Dismiss LCR update" title="Dismiss"
                            className="px-1 py-0.5 text-sky-700 hover:bg-sky-100 rounded-r">✕</button>
                        )}
                      </span>
                    );
                  })()}
                  {(() => {
                    const next = nextStatus(r);
                    if (!next) return null;
                    const needsAssignee = NEEDS_ASSIGNEE.has(next) && assignees.length > 0;
                    return (
                      <span>
                        <button type="button" title={`Move to ${next}`}
                          onClick={e => {
                            e.stopPropagation();
                            if (needsAssignee) {
                              const b = e.currentTarget.getBoundingClientRect();
                              setAssigning(a => a?.id === r.id ? null : { id: r.id, left: Math.min(b.left, window.innerWidth - 200), top: b.bottom + 4 });
                            }
                            else onAdvance(r, next);
                          }}
                          className="text-xs px-1.5 py-0.5 rounded border border-gray-200 text-gray-500 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50">
                          ▸ {statusLabel(next)}
                        </button>
                        {assigning?.id === r.id && (
                          <>
                            {/* Click anywhere else to cancel. */}
                            <span className="fixed inset-0 z-40" onClick={e => { e.stopPropagation(); setAssigning(null); }} />
                            <span className="fixed z-50 w-48 rounded-md border border-gray-200 bg-white shadow-lg p-1.5 block"
                              style={{ left: assigning.left, top: assigning.top }}
                              onClick={e => e.stopPropagation()}>
                              <span className="block text-xs text-gray-500 px-1.5 pb-1">Assign to:</span>
                              {assignees.map(a => (
                                <button key={a} type="button"
                                  onClick={() => { setAssigning(null); onAdvance(r, next, a); }}
                                  className={`block w-full text-left text-sm px-1.5 py-1 rounded hover:bg-blue-50 ${a === r.assigned_to ? 'font-semibold text-blue-700' : 'text-gray-800'}`}>
                                  {a}
                                </button>
                              ))}
                            </span>
                          </>
                        )}
                      </span>
                    );
                  })()}
                </div>
              </td>
              <td className="px-3 py-1.5 text-gray-600">{r.assigned_to}</td>
              <td className="px-3 py-1.5 text-gray-600">{r.organization}</td>
              <td className="px-3 py-1.5 text-gray-600">
                {r.type === 'Release'
                  ? (r.release_recorded ? '✓R' : '')
                  : <>{r.sustain_recorded ? '✓S' : ''}{r.set_apart_recorded ? ' ✓A' : ''}</>}
              </td>
              <td className="px-3 py-1.5">
                <button onClick={async e => { e.stopPropagation(); if (await confirm({ message: `Delete ${stripBold(r.member || '') || 'this entry'}${r.calling ? ` — ${r.calling}` : ''}?` })) onDelete(r.id); }} className="btn-delete" aria-label="Delete" title="Delete"><i className="ti ti-trash" aria-hidden="true" /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
