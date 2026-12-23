// Private messages between hub users: only the people in a conversation can read it.
// New messages are emailed (without their text) by the mailer worker.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError, type ChatMessage, type Conversation } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatWhen } from '../lib/messaging';
import { useConfirm } from '../components/ConfirmDialog';
import { toast } from '../lib/toast';

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again.');

export default function Messages() {
  const [params, setParams] = useSearchParams();
  const openId = Number(params.get('c')) || null;
  const composing = params.get('new') === '1';
  const { data: list = [], isLoading } = useQuery({ queryKey: ['conversations'], queryFn: api.messages.list });

  const open = (id: number | null) => setParams(id ? { c: String(id) } : {});
  const startNew = () => setParams({ new: '1' });

  return (
    <div className="max-w-5xl">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h1 className="text-2xl font-bold text-gray-900">Messages</h1>
        <button type="button" onClick={startNew} className="btn btn-primary">+ New Message</button>
      </div>
      <p className="text-sm text-gray-500 mb-4">Private messages with other hub users. Only the people in a conversation can read it.</p>

      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start">
        {/* On a phone, the list hides while a conversation or a new message is open. */}
        <div className={openId || composing ? 'hidden md:block' : ''}>
          {isLoading ? <p className="text-sm text-gray-500">Loading...</p>
            : list.length === 0 ? <p className="text-sm text-gray-500">No messages yet.</p>
            : (
              <ul className="bg-white rounded-lg border border-gray-200 divide-y divide-gray-100">
                {list.map(c => (
                  <li key={c.id}>
                    <button type="button" onClick={() => open(c.id)}
                      className={`w-full text-left px-3 py-2.5 hover:bg-gray-50 ${openId === c.id ? 'bg-blue-50' : ''}`}>
                      <div className="flex items-center gap-2">
                        <span className={`truncate text-sm ${c.unread ? 'font-bold text-gray-900' : 'font-medium text-gray-800'}`}>{c.others || 'Just you'}</span>
                        {c.unread > 0 && <span className="shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[11px] font-semibold inline-flex items-center justify-center">{c.unread}</span>}
                        <span className="ml-auto shrink-0 text-xs text-gray-500">{formatWhen(c.last_message_at)}</span>
                      </div>
                      {c.subject && <p className="text-sm text-gray-700 truncate">{c.subject}</p>}
                      <p className="text-xs text-gray-500 truncate">{c.last_author ? `${c.last_author}: ` : ''}{c.last_body}</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </div>
        <div className={openId || composing ? '' : 'hidden md:block'}>
          {composing ? <NewMessage onSent={id => open(id)} onCancel={() => open(null)} />
            : openId ? <ConversationView id={openId} onBack={() => open(null)} />
            : <p className="text-sm text-gray-500 md:pt-2">Choose a conversation, or start a new message.</p>}
        </div>
      </div>
    </div>
  );
}

function NewMessage({ onSent, onCancel }: { onSent: (id: number) => void; onCancel: () => void }) {
  const qc = useQueryClient();
  const { data: users = [] } = useQuery({ queryKey: ['message-users'], queryFn: api.messages.users });
  const [picked, setPicked] = useState<number[]>([]);
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter(u => !picked.includes(u.id) && (!q || u.name.toLowerCase().includes(q) || u.church_role.toLowerCase().includes(q)));
  }, [users, picked, search]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (picked.length === 0) { toast.error('Choose at least one person.'); return; }
    if (!body.trim()) { toast.error('Write a message first.'); return; }
    setSending(true);
    try {
      const conv = await api.messages.start(picked, subject, body);
      await qc.invalidateQueries({ queryKey: ['conversations'] });
      onSent(conv.id);
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={send} className="bg-white rounded-lg border border-gray-200 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-gray-900">New Message</h2>
        <button type="button" onClick={onCancel} className="text-sm text-gray-600 hover:text-gray-900">Cancel</button>
      </div>
      <div>
        <span className="text-xs font-bold uppercase tracking-wide text-gray-500">To</span>
        {picked.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-1">
            {picked.map(id => {
              const u = users.find(x => x.id === id);
              return (
                <span key={id} className="inline-flex items-center gap-1 rounded-full bg-blue-100 text-blue-800 text-sm pl-2.5 pr-1 py-0.5">
                  {u?.name ?? 'Someone'}
                  <button type="button" aria-label={`Remove ${u?.name ?? ''}`} onClick={() => setPicked(p => p.filter(x => x !== id))}
                    className="w-5 h-5 rounded-full hover:bg-blue-200 leading-none">×</button>
                </span>
              );
            })}
          </div>
        )}
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or calling…"
          aria-label="Search people" className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
        {search.trim() && (
          <ul className="mt-1 border border-gray-200 rounded-md divide-y divide-gray-100">
            {matches.length === 0 && <li className="px-3 py-2 text-sm text-gray-500">No one matches.</li>}
            {matches.slice(0, 8).map(u => (
              <li key={u.id}>
                <button type="button" onClick={() => { setPicked(p => [...p, u.id]); setSearch(''); }}
                  className="w-full text-left px-3 py-1.5 text-sm hover:bg-gray-50">
                  {u.name}{u.church_role && <span className="text-gray-500"> · {u.church_role}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <label className="block">
        <span className="text-xs font-bold uppercase tracking-wide text-gray-500">Subject (optional)</span>
        <input type="text" value={subject} maxLength={200} onChange={e => setSubject(e.target.value)}
          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
      </label>
      <label className="block">
        <span className="text-xs font-bold uppercase tracking-wide text-gray-500">Message</span>
        <textarea rows={5} value={body} onChange={e => setBody(e.target.value)}
          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
      </label>
      <div className="flex justify-end">
        <button type="submit" disabled={sending} className="btn btn-primary">{sending ? 'Sending…' : 'Send'}</button>
      </div>
    </form>
  );
}

function ConversationView({ id, onBack }: { id: number; onBack: () => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const { user } = useAuth();
  const { data: conv, isLoading, error } = useQuery({ queryKey: ['conversation', id], queryFn: () => api.messages.get(id) });
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  // Opening (and each refresh) marks it read, so update the unread counts.
  useEffect(() => {
    if (conv) {
      qc.invalidateQueries({ queryKey: ['messages-unread'] });
      qc.invalidateQueries({ queryKey: ['conversations'] });
    }
  }, [conv?.messages.length, conv, qc]);

  const setConv = (c: Conversation) => qc.setQueryData(['conversation', id], c);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reply.trim()) return;
    setSending(true);
    try {
      setConv(await api.messages.reply(id, reply));
      setReply('');
      qc.invalidateQueries({ queryKey: ['conversations'] });
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setSending(false);
    }
  };

  const leave = async () => {
    if (!await confirm({ title: 'Leave conversation', message: 'It will disappear from your Messages. The others keep it and can still reply to each other.', confirmLabel: 'Leave' })) return;
    try {
      await api.messages.leave(id);
      await qc.invalidateQueries({ queryKey: ['conversations'] });
      onBack();
    } catch (err) {
      toast.error(errText(err));
    }
  };

  if (isLoading) return <p className="text-sm text-gray-500">Loading...</p>;
  if (error || !conv) return <p className="text-sm text-gray-500">This conversation isn’t available.</p>;
  const others = conv.members.filter(m => m.user_id !== user?.id);

  return (
    <div className="bg-white rounded-lg border border-gray-200">
      <div className="px-4 py-3 border-b border-gray-200">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onBack} className="md:hidden text-sm text-blue-700">← All messages</button>
          <button type="button" onClick={leave} className="ml-auto text-xs text-gray-500 hover:text-red-700">Leave conversation</button>
        </div>
        {conv.subject && <h2 className="font-semibold text-gray-900">{conv.subject}</h2>}
        <p className="text-sm text-gray-600">With {others.length ? others.map(m => m.name).join(', ') : 'no one else'}</p>
      </div>
      <ul className="px-4 py-3 space-y-3">
        {conv.messages.map(m => <MessageRow key={m.id} conversationId={id} message={m} mine={m.user_id === user?.id} onChange={setConv} />)}
      </ul>
      {others.length > 0 && (
        <form onSubmit={send} className="px-4 py-3 border-t border-gray-200 space-y-2">
          <textarea rows={3} value={reply} onChange={e => setReply(e.target.value)} placeholder="Write a reply…" aria-label="Reply"
            className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
          <div className="flex justify-end">
            <button type="submit" disabled={sending || !reply.trim()} className="btn btn-primary">{sending ? 'Sending…' : 'Reply'}</button>
          </div>
        </form>
      )}
    </div>
  );
}

function MessageRow({ conversationId, message, mine, onChange }: {
  conversationId: number; message: ChatMessage; mine: boolean; onChange: (c: Conversation) => void;
}) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<string | null>(null);

  const save = async () => {
    if (editing === null || !editing.trim()) return;
    try {
      onChange(await api.messages.edit(conversationId, message.id, editing));
      setEditing(null);
    } catch (err) {
      toast.error(errText(err));
    }
  };
  const remove = async () => {
    if (!await confirm({ title: 'Delete message', message: 'Delete this message for everyone in the conversation?', confirmLabel: 'Delete' })) return;
    try {
      onChange(await api.messages.remove(conversationId, message.id));
    } catch (err) {
      toast.error(errText(err));
    }
  };

  return (
    <li className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] rounded-lg px-3 py-2 ${mine ? 'bg-blue-50 border border-blue-100' : 'bg-gray-50 border border-gray-200'}`}>
        <p className="text-xs text-gray-500">
          <span className="font-semibold text-gray-700">{mine ? 'You' : message.author_name}</span> · {formatWhen(message.created_at)}{message.edited_at ? ' · edited' : ''}
        </p>
        {editing !== null ? (
          <div className="mt-1 space-y-1">
            <textarea rows={3} value={editing} onChange={e => setEditing(e.target.value)} aria-label="Edit message"
              className="block w-full min-w-[16rem] rounded-md border border-gray-300 px-2 py-1 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="text-xs text-gray-600">Cancel</button>
              <button type="button" onClick={save} className="text-xs font-semibold text-blue-700">Save</button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-900 whitespace-pre-wrap break-words">{message.body}</p>
        )}
        {mine && editing === null && (
          <div className="flex justify-end gap-3 mt-1">
            <button type="button" onClick={() => setEditing(message.body)} className="text-xs text-gray-500 hover:text-blue-700">Edit</button>
            <button type="button" onClick={remove} className="text-xs text-gray-500 hover:text-red-700">Delete</button>
          </div>
        )}
      </div>
    </li>
  );
}
