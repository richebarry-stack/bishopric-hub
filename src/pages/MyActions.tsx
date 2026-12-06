import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { api, type Task } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useMyActionItems, type ActionItem } from '../lib/myActions';
import { useTable } from '../lib/useTable';
import Modal from '../components/Modal';
import { Textarea } from '../components/FormFields';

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

export default function MyActions() {
  const { user } = useAuth();
  const { items, isLoading } = useMyActionItems();
  // Action Items' notes can be added or edited right here (saved to the task itself).
  const { update: updateTask } = useTable<Task>('tasks', { enabled: false });
  const [noteFor, setNoteFor] = useState<{ item: ActionItem; text: string } | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const saveNote = async () => {
    if (!noteFor?.item.taskId) return;
    setSavingNote(true);
    try {
      await updateTask(noteFor.item.taskId, { notes: noteFor.text.trim() });
      setNoteFor(null);
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-1">My Actions</h1>
      <p className="text-sm text-gray-500 mb-4">
        Everything currently assigned to you{user?.church_role ? <> as <span className="font-medium text-gray-700">{user.church_role}</span></> : null}, gathered in one place.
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
          {items.map(item => item.taskId ? (
            <div key={item.id} className="bg-white rounded-lg border border-gray-200 p-3">
              <div className="flex items-start justify-between gap-3">
                <Link to={item.link} className="min-w-0 hover:underline decoration-gray-300">
                  <p className="font-medium text-gray-900">{item.label}</p>
                  {item.detail && <p className="text-sm text-gray-500">{item.detail}</p>}
                </Link>
                <div className="text-right shrink-0">
                  {item.date && <p className="text-xs text-gray-400 whitespace-nowrap">{item.date.slice(0, 10)}</p>}
                  <p className="text-xs text-blue-500 whitespace-nowrap">{item.source}</p>
                </div>
              </div>
              {item.notes && <p className="text-sm text-gray-700 whitespace-pre-wrap mt-1">{item.notes}</p>}
              <button type="button" onClick={() => setNoteFor({ item, text: item.notes || '' })}
                className="text-xs text-blue-600 hover:text-blue-800 mt-1">
                {item.notes ? 'Edit notes' : '+ Add notes'}
              </button>
            </div>
          ) : (
            <Link key={item.id} to={item.link}
              className="block bg-white rounded-lg border border-gray-200 p-3 hover:border-blue-300 hover:shadow-sm transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-gray-900">{item.label}</p>
                  {item.detail && <p className="text-sm text-gray-500">{item.detail}</p>}
                </div>
                <div className="text-right shrink-0">
                  {item.date && <p className="text-xs text-gray-400 whitespace-nowrap">{item.date.slice(0, 10)}</p>}
                  <p className="text-xs text-blue-500 whitespace-nowrap">{item.source}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      <Modal open={!!noteFor} onClose={() => setNoteFor(null)} title="Action item notes">
        {noteFor && (
          <form onSubmit={e => { e.preventDefault(); saveNote(); }} className="space-y-3">
            <p className="text-sm font-medium text-gray-900">{noteFor.item.label}</p>
            <Textarea label="Notes" value={noteFor.text} onChange={v => setNoteFor({ ...noteFor, text: v })} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setNoteFor(null)} className="px-4 py-2 text-sm text-gray-600">Cancel</button>
              <button type="submit" disabled={savingNote} className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700 disabled:opacity-50">Save</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
