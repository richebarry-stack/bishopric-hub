import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, type User } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useMyActionItems, type ActionItem } from '../lib/myActions';
import type { ManageAction } from '../../shared/actionItems';
import { useTable } from '../lib/useTable';
import Modal from '../components/Modal';
import { Input, Textarea } from '../components/FormFields';
import AssignedToField from '../components/AssignedToField';
import { CALLING_TYPE_STATUSES, RELEASE_TYPE_STATUSES, SETUP_STATUSES } from '../lib/constants';

// Ward Council-only accounts can't open the Email Notifications page, so their
// on/off switch for assignment emails lives here.
function EmailToggle() {
  const { user, setEmailNotifications } = useAuth();
  const [saved, setSaved] = useState(false);
  const mutation = useMutation({
    mutationFn: (next: boolean) => api.auth.setEmailPreference(next),
    onSuccess: (_r, next) => {
      setEmailNotifications(next);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    },
  });
  const enabled = user?.email_notifications !== false;
  return (
    <label className="flex items-center gap-2 text-sm text-gray-700 mb-4 bg-white rounded-lg border border-gray-200 px-3 py-2">
      <input type="checkbox" checked={enabled} disabled={mutation.isPending}
        onChange={e => mutation.mutate(e.target.checked)} />
      <span>Email me at {user?.email} when I'm given a new assignment, plus a weekly summary</span>
      {saved && <span className="text-xs text-green-600">Saved</span>}
    </label>
  );
}

type TaskEdit = Extract<ManageAction, { kind: 'task' }>;
type Update = (table: ManageAction['table'], id: number, data: Record<string, unknown>) => Promise<unknown>;

const selectClass = 'rounded-md border border-gray-300 px-2 py-1 text-xs text-gray-700';

/** The in-place controls for one item: a status dropdown, a "done" button or a date. */
function ItemControls({ m, save, onEditTask }: { m: ManageAction; save: (data: Record<string, unknown>) => void; onEditTask: () => void }) {
  switch (m.kind) {
    case 'task':
      return (
        <button type="button" onClick={onEditTask} className="text-xs text-blue-600 hover:text-blue-800">
          Edit{m.notes.trim() ? '' : ' / add notes'}
        </button>
      );
    case 'calling-status': {
      const statuses = m.type === 'Release' ? RELEASE_TYPE_STATUSES : CALLING_TYPE_STATUSES;
      return (
        <label className="text-xs text-gray-500 flex items-center gap-1.5">
          Status
          <select value={m.status} onChange={e => save({ status: e.target.value })} className={selectClass}>
            {(statuses.includes(m.status) ? statuses : [m.status, ...statuses]).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      );
    }
    case 'setup-status':
      return (
        <label className="text-xs text-gray-500 flex items-center gap-1.5">
          Setup
          <select value={m.setup_status} onChange={e => save({ setup_status: e.target.value })} className={selectClass}>
            {(SETUP_STATUSES.includes(m.setup_status) ? SETUP_STATUSES : [m.setup_status, ...SETUP_STATUSES]).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      );
    case 'mark':
      return (
        <button type="button" onClick={() => save(m.patch)}
          className="text-xs font-medium px-2.5 py-1 rounded-md border border-green-300 text-green-700 hover:bg-green-50">
          ✓ {m.button}
        </button>
      );
    case 'follow-up':
      return (
        <label className="text-xs text-gray-500 flex items-center gap-1.5">
          Next follow-up
          <input type="date" defaultValue={m.date} className={selectClass}
            onBlur={e => { if (e.target.value && e.target.value !== m.date) save({ next_follow_up: e.target.value }); }} />
        </label>
      );
  }
}

function ItemCard({ item, update, onEditTask, onEditNotes }: {
  item: ActionItem; update: Update; onEditTask: (t: TaskEdit) => void; onEditNotes: (item: ActionItem) => void;
}) {
  const m = item.manage;
  const [busy, setBusy] = useState(false);
  const save = async (data: Record<string, unknown>) => {
    if (!m) return;
    setBusy(true);
    try { await update(m.table, m.id, data); } finally { setBusy(false); }
  };
  const notes = item.notes?.text.trim() || '';
  return (
    <div className={`bg-white rounded-lg border border-gray-200 p-3 ${busy ? 'opacity-60' : ''}`}>
      <div className="flex items-start gap-3">
        {m?.kind === 'task' && (
          <input type="checkbox" checked={false} disabled={busy} onChange={() => save({ done: 1 })}
            title="Mark done" aria-label={`Mark "${item.label}" done`}
            className="mt-1 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
        )}
        <Link to={item.link} className="min-w-0 flex-1 group">
          <p className="font-medium text-gray-900 group-hover:underline decoration-gray-300">{item.label}</p>
          {item.detail && <p className="text-sm text-gray-500">{item.detail}</p>}
        </Link>
        <div className="text-right shrink-0">
          {item.date && <p className="text-xs text-gray-400 whitespace-nowrap">{item.date.slice(0, 10)}</p>}
          <Link to={item.link} className="text-xs text-blue-500 hover:text-blue-700 whitespace-nowrap">{item.source} ↗</Link>
        </div>
      </div>
      {notes && <p className="text-sm text-gray-700 whitespace-pre-wrap mt-1">{notes}</p>}
      {(m || item.notes) && (
        <div className={`mt-2 flex flex-wrap items-center gap-3 ${busy ? 'pointer-events-none' : ''}`}>
          {m && <ItemControls m={m} save={save} onEditTask={() => m.kind === 'task' && onEditTask(m)} />}
          {/* Action Items edit their notes in the Edit window; everything else gets its own button. */}
          {item.notes && m?.kind !== 'task' && (
            <button type="button" onClick={() => onEditNotes(item)} className="text-xs text-blue-600 hover:text-blue-800">
              {notes ? 'Edit notes' : '+ Add notes'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function MyActions() {
  const { user } = useAuth();
  const { items, isLoading } = useMyActionItems();

  // Each table's update goes through useTable so it shares the cache the list is built
  // from (and its "someone else changed this" check); a finished item drops off at once.
  const off = { enabled: false };
  const tables = {
    'tasks': useTable('tasks', off).update,
    'calling-pipeline': useTable('calling-pipeline', off).update,
    'interview-pipeline': useTable('interview-pipeline', off).update,
    'babies': useTable('babies', off).update,
    'ordinances': useTable('ordinances', off).update,
    'welfare-cases': useTable('welfare-cases', off).update,
  };
  const update: Update = (table, id, data) => tables[table](id, data);

  // Notes on any item, saved to its source record (the same notes as on that page).
  const [notesFor, setNotesFor] = useState<{ item: ActionItem; text: string } | null>(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const saveNotes = async () => {
    const target = notesFor?.item.notes;
    if (!notesFor || !target) return;
    setSavingNotes(true);
    try {
      await update(target.table, target.id, { notes: notesFor.text.trim() });
      setNotesFor(null);
    } finally {
      setSavingNotes(false);
    }
  };

  const { data: allUsers = [] } = useQuery<User[]>({ queryKey: ['users'], queryFn: () => fetch('/api/users').then(r => r.json()) });
  const assignableNames = useMemo(() => [...new Set(allUsers.map(u => u.name))].sort(), [allUsers]);
  const [editing, setEditing] = useState<TaskEdit | null>(null);
  const [saving, setSaving] = useState(false);
  const saveTask = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await update('tasks', editing.id, {
        task: editing.task, assigned_to: editing.assigned_to, due_date: editing.due_date, notes: editing.notes.trim(),
      });
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-1">My Actions</h1>
      <p className="text-sm text-gray-500 mb-4">
        Everything currently assigned to you{user?.church_role ? <> as <span className="font-medium text-gray-700">{user.church_role}</span></> : null}, gathered in one place. Update or finish items right here.
      </p>
      {user?.hub === 'wc' && <EmailToggle />}

      {isLoading ? (
        <p className="text-gray-400 text-sm">Loading...</p>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-200 p-8 text-center">
          <p className="text-gray-400">Nothing needs your attention right now.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map(item => <ItemCard key={item.id} item={item} update={update} onEditTask={setEditing}
            onEditNotes={i => setNotesFor({ item: i, text: i.notes?.text || '' })} />)}
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit Action Item">
        {editing && (
          <form onSubmit={e => { e.preventDefault(); saveTask(); }} className="space-y-3">
            <Textarea label="Task" value={editing.task} onChange={v => setEditing({ ...editing, task: v })} />
            <AssignedToField value={editing.assigned_to} onChange={v => setEditing({ ...editing, assigned_to: v })} options={assignableNames} />
            <Input label="Due Date" type="date" value={editing.due_date} onChange={v => setEditing({ ...editing, due_date: v })} />
            <Textarea label="Notes" value={editing.notes} onChange={v => setEditing({ ...editing, notes: v })} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-sm text-gray-600">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700 disabled:opacity-50">Save</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!notesFor} onClose={() => setNotesFor(null)} title="Notes">
        {notesFor && (
          <form onSubmit={e => { e.preventDefault(); saveNotes(); }} className="space-y-3">
            <div>
              <p className="text-sm font-medium text-gray-900">{notesFor.item.label}</p>
              <p className="text-xs text-gray-500">The same notes you see on this item’s own page.</p>
            </div>
            <Textarea label="Notes" rows={5} value={notesFor.text} onChange={v => setNotesFor({ ...notesFor, text: v })} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setNotesFor(null)} className="px-4 py-2 text-sm text-gray-600">Cancel</button>
              <button type="submit" disabled={savingNotes} className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700 disabled:opacity-50">Save</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
