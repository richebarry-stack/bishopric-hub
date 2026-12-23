// The message board for the hub being viewed (Bishopric, Ward Council or Youth Council):
// anyone who can open the hub can post announcements and reply. Authors edit and delete
// their own; admins can pin posts to the top and delete anything.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type BoardPost, type BoardReply } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatWhen, useBoardHub } from '../lib/messaging';
import { BOARD_NAMES, type BoardHub } from '../../shared/messaging';
import { useConfirm } from '../components/ConfirmDialog';
import { toast } from '../lib/toast';

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
const inputCls = 'block w-full rounded-md border border-gray-300 px-3 py-2 text-sm';

export default function MessageBoard() {
  const hub = useBoardHub();
  if (!hub) return <p className="text-sm text-gray-500">There’s no message board for this hub.</p>;
  return <Board hub={hub} />;
}

function Board({ hub }: { hub: BoardHub }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const { data: posts = [], isLoading } = useQuery({ queryKey: ['board', hub], queryFn: () => api.board.list(hub) });
  const [composing, setComposing] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['board', hub] });

  // Looking at the board marks it read (again whenever new posts or replies arrive).
  const activity = posts.reduce((n, p) => n + 1 + p.replies.length, 0);
  useEffect(() => {
    api.board.markRead(hub).then(() => qc.invalidateQueries({ queryKey: ['board-unread'] })).catch(() => {});
  }, [hub, activity, qc]);

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h1 className="text-2xl font-bold text-gray-900">{BOARD_NAMES[hub]} Message Board</h1>
        {!composing && <button type="button" onClick={() => setComposing(true)} className="btn btn-primary">+ New Post</button>}
      </div>
      <p className="text-sm text-gray-500 mb-4">
        Announcements and discussion for everyone who uses the {BOARD_NAMES[hub]} hub. For something only certain people should see, use Messages instead.
      </p>
      {composing && <PostForm hub={hub} isAdmin={isAdmin} onDone={() => { setComposing(false); refresh(); }} onCancel={() => setComposing(false)} />}
      {isLoading ? <p className="text-sm text-gray-500">Loading...</p>
        : posts.length === 0 ? <p className="text-sm text-gray-500">No posts yet.</p>
        : <div className="space-y-4">{posts.map(p => <PostCard key={p.id} hub={hub} post={p} meId={user?.id} isAdmin={isAdmin} onChange={refresh} />)}</div>}
    </div>
  );
}

function PostForm({ hub, isAdmin, post, onDone, onCancel }: {
  hub: BoardHub; isAdmin: boolean; post?: BoardPost; onDone: () => void; onCancel: () => void;
}) {
  const [title, setTitle] = useState(post?.title ?? '');
  const [body, setBody] = useState(post?.body ?? '');
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { toast.error('Give the post a title.'); return; }
    setSaving(true);
    try {
      if (post) await api.board.update(hub, post.id, { title, body });
      else await api.board.create(hub, { title, body, ...(isAdmin && pinned ? { pinned: true } : {}) });
      onDone();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="bg-white rounded-lg border border-gray-200 p-4 space-y-3 mb-4">
      <label className="block">
        <span className="text-xs font-bold uppercase tracking-wide text-gray-500">Title</span>
        <input type="text" value={title} maxLength={200} onChange={e => setTitle(e.target.value)} className={`mt-1 ${inputCls}`} />
      </label>
      <label className="block">
        <span className="text-xs font-bold uppercase tracking-wide text-gray-500">Post</span>
        <textarea rows={5} value={body} onChange={e => setBody(e.target.value)} className={`mt-1 ${inputCls}`} />
      </label>
      {isAdmin && !post && (
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} />
          Pin to the top of the board
        </label>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-4 py-2 text-sm text-gray-600">Cancel</button>
        <button type="submit" disabled={saving} className="btn btn-primary">{saving ? 'Saving…' : post ? 'Save' : 'Post'}</button>
      </div>
    </form>
  );
}

function PostCard({ hub, post, meId, isAdmin, onChange }: {
  hub: BoardHub; post: BoardPost; meId?: number; isAdmin: boolean; onChange: () => void;
}) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const mine = post.user_id === meId;

  const run = async (fn: () => Promise<unknown>) => {
    try { await fn(); onChange(); } catch (err) { toast.error(errText(err)); }
  };
  const remove = async () => {
    if (!await confirm({ title: 'Delete post', message: `Delete “${post.title}” and all its replies?`, confirmLabel: 'Delete' })) return;
    run(() => api.board.remove(hub, post.id));
  };
  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reply.trim()) return;
    setSending(true);
    await run(async () => { await api.board.reply(hub, post.id, reply); setReply(''); });
    setSending(false);
  };

  if (editing) return <PostForm hub={hub} isAdmin={isAdmin} post={post} onDone={() => { setEditing(false); onChange(); }} onCancel={() => setEditing(false)} />;

  return (
    <article className={`bg-white rounded-lg border ${post.pinned ? 'border-amber-300' : 'border-gray-200'}`}>
      <div className="px-4 pt-3 pb-2">
        <div className="flex items-start gap-2">
          <h2 className="font-semibold text-gray-900 break-words">{post.title}</h2>
          {!!post.pinned && <span className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800">Pinned</span>}
        </div>
        <p className="text-xs text-gray-500">{post.author_name} · {formatWhen(post.created_at)}{post.edited_at ? ' · edited' : ''}</p>
        {post.body && <p className="mt-2 text-sm text-gray-900 whitespace-pre-wrap break-words">{post.body}</p>}
        {(mine || isAdmin) && (
          <div className="flex gap-3 mt-2">
            {mine && <button type="button" onClick={() => setEditing(true)} className="text-xs text-gray-500 hover:text-blue-700">Edit</button>}
            {isAdmin && <button type="button" onClick={() => run(() => api.board.update(hub, post.id, { pinned: !post.pinned }))} className="text-xs text-gray-500 hover:text-blue-700">{post.pinned ? 'Unpin' : 'Pin to top'}</button>}
            <button type="button" onClick={remove} className="text-xs text-gray-500 hover:text-red-700">Delete</button>
          </div>
        )}
      </div>
      {post.replies.length > 0 && (
        <ul className="border-t border-gray-100 px-4 py-2 space-y-2 bg-gray-50">
          {post.replies.map(r => <ReplyRow key={r.id} hub={hub} reply={r} mine={r.user_id === meId} isAdmin={isAdmin} onChange={onChange} />)}
        </ul>
      )}
      <form onSubmit={sendReply} className="border-t border-gray-100 px-4 py-2 flex gap-2 items-end">
        <textarea rows={1} value={reply} onChange={e => setReply(e.target.value)} placeholder="Write a reply…" aria-label={`Reply to ${post.title}`}
          className={`${inputCls} py-1.5`} />
        <button type="submit" disabled={sending || !reply.trim()} className="btn btn-primary shrink-0">Reply</button>
      </form>
    </article>
  );
}

function ReplyRow({ hub, reply, mine, isAdmin, onChange }: {
  hub: BoardHub; reply: BoardReply; mine: boolean; isAdmin: boolean; onChange: () => void;
}) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    try { await fn(); onChange(); return true; } catch (err) { toast.error(errText(err)); return false; }
  };
  const save = async () => {
    if (editing === null || !editing.trim()) return;
    if (await run(() => api.board.editReply(hub, reply.post_id, reply.id, editing))) setEditing(null);
  };
  const remove = async () => {
    if (!await confirm({ title: 'Delete reply', message: 'Delete this reply?', confirmLabel: 'Delete' })) return;
    run(() => api.board.removeReply(hub, reply.post_id, reply.id));
  };

  return (
    <li className="text-sm">
      <p className="text-xs text-gray-500"><span className="font-semibold text-gray-700">{reply.author_name}</span> · {formatWhen(reply.created_at)}{reply.edited_at ? ' · edited' : ''}</p>
      {editing !== null ? (
        <div className="mt-1 space-y-1">
          <textarea rows={2} value={editing} onChange={e => setEditing(e.target.value)} aria-label="Edit reply" className={inputCls} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className="text-xs text-gray-600">Cancel</button>
            <button type="button" onClick={save} className="text-xs font-semibold text-blue-700">Save</button>
          </div>
        </div>
      ) : (
        <p className="text-gray-900 whitespace-pre-wrap break-words">{reply.body}</p>
      )}
      {(mine || isAdmin) && editing === null && (
        <div className="flex gap-3">
          {mine && <button type="button" onClick={() => setEditing(reply.body)} className="text-xs text-gray-500 hover:text-blue-700">Edit</button>}
          <button type="button" onClick={remove} className="text-xs text-gray-500 hover:text-red-700">Delete</button>
        </div>
      )}
    </li>
  );
}
