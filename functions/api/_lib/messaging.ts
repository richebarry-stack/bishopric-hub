// Private messages (/api/messages) and the hub message boards (/api/board).
// A private conversation is readable only by the people in it, admins included.
// Each board belongs to a hub (shared/messaging.ts says who can open which); anyone who
// can open that hub can post and reply. Authors edit and delete their own posts, replies
// and messages; admins can also pin board posts and delete anything on a board.
// The mailer worker emails new private messages (workers/mailer).
import { BOARD_HUBS, boardHubsFor, canMessage, type BoardHub } from '../../../shared/messaging';
import { json, type Ctx, type Session } from './core';

const MAX_BODY = 10_000;
const MAX_TITLE = 200;
const MAX_RECIPIENTS = 50;

type Body = Record<string, unknown>;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const now = () => new Date().toISOString();

async function readBody(request: Request): Promise<Body> {
  try { return (await request.json()) as Body; } catch { return {}; }
}

export async function handleMessaging(ctx: Ctx, session: Session): Promise<Response | null> {
  const [root] = ctx.routeParts;
  if (root === 'messages') {
    if (!canMessage(session)) return json({ error: 'Forbidden' }, 403);
    return handleMessages(ctx, session);
  }
  if (root === 'board' || root === 'board-unread') {
    if (session.role === 'guest') return json({ error: 'Forbidden' }, 403);
    return root === 'board-unread' ? boardUnread(ctx, session) : handleBoard(ctx, session);
  }
  return null;
}

// ── Private messages ─────────────────────────────────────────────────────────

async function isMember(db: D1Database, conversationId: number, userId: number): Promise<boolean> {
  return !!(await db.prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?').bind(conversationId, userId).first());
}

async function conversationDetail(db: D1Database, id: number) {
  const conv = await db.prepare('SELECT id, subject, created_by, created_at, last_message_at FROM conversations WHERE id = ?').bind(id).first();
  const members = (await db.prepare(
    `SELECT cm.user_id, COALESCE(u.name, 'Former user') AS name, COALESCE(u.church_role, '') AS church_role
     FROM conversation_members cm LEFT JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ? ORDER BY name`
  ).bind(id).all()).results;
  const messages = (await db.prepare(
    `SELECT m.id, m.user_id, COALESCE(u.name, m.author_name) AS author_name, m.body, m.created_at, m.edited_at
     FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.conversation_id = ? ORDER BY m.created_at, m.id`
  ).bind(id).all()).results;
  return { ...conv, members, messages };
}

async function handleMessages(ctx: Ctx, session: Session): Promise<Response> {
  const { db, routeParts, method, request } = ctx;
  const me = session.user_id;
  const [, a, b, c] = routeParts;

  // Who can be messaged: every hub user except guest accounts and yourself.
  if (a === 'users' && method === 'GET') {
    const { results } = await db.prepare(
      "SELECT id, name, church_role FROM users WHERE role <> 'guest' AND id <> ? ORDER BY name"
    ).bind(me).all();
    return json(results);
  }

  if (a === 'unread' && method === 'GET') {
    const row = await db.prepare(
      `SELECT COUNT(*) AS n FROM conversation_members cm WHERE cm.user_id = ? AND EXISTS (
         SELECT 1 FROM messages m WHERE m.conversation_id = cm.conversation_id AND m.user_id <> ? AND m.created_at > cm.last_read_at)`
    ).bind(me, me).first<{ n: number }>();
    return json({ count: row?.n ?? 0 });
  }

  // The conversation list, newest first, with who's in each and the latest message.
  if (!a && method === 'GET') {
    const { results } = await db.prepare(
      `SELECT c.id, c.subject, c.last_message_at,
         (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.user_id <> ? AND m.created_at > cm.last_read_at) AS unread,
         (SELECT m.body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_body,
         (SELECT COALESCE(u.name, m.author_name) FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_author,
         (SELECT GROUP_CONCAT(COALESCE(u.name, 'Former user'), ', ') FROM conversation_members o LEFT JOIN users u ON u.id = o.user_id WHERE o.conversation_id = c.id AND o.user_id <> ?) AS others
       FROM conversations c JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
       ORDER BY c.last_message_at DESC`
    ).bind(me, me, me).all<{ last_body: string | null }>();
    return json(results.map(r => ({ ...r, last_body: (r.last_body || '').slice(0, 160) })));
  }

  // Start a conversation: { recipient_ids, subject?, body }.
  if (!a && method === 'POST') {
    const body = await readBody(request);
    const message = text(body.body, MAX_BODY);
    const subject = text(body.subject, MAX_TITLE);
    const ids = [...new Set((Array.isArray(body.recipient_ids) ? body.recipient_ids : []).map(Number))]
      .filter(id => Number.isInteger(id) && id > 0 && id !== me);
    if (!message) return json({ error: 'Write a message first' }, 400);
    if (ids.length === 0) return json({ error: 'Choose at least one person' }, 400);
    if (ids.length > MAX_RECIPIENTS) return json({ error: `At most ${MAX_RECIPIENTS} people` }, 400);
    const found = (await db.prepare(
      `SELECT id FROM users WHERE role <> 'guest' AND id IN (${ids.map(() => '?').join(',')})`
    ).bind(...ids).all<{ id: number }>()).results;
    if (found.length !== ids.length) return json({ error: 'Someone you chose is not a hub user' }, 400);
    const t = now();
    const conv = await db.prepare('INSERT INTO conversations (subject, created_by, created_at, last_message_at) VALUES (?, ?, ?, ?)')
      .bind(subject, me, t, t).run();
    const id = Number(conv.meta.last_row_id);
    await db.batch([
      db.prepare('INSERT INTO conversation_members (conversation_id, user_id, last_read_at, emailed_through) VALUES (?, ?, ?, ?)').bind(id, me, t, t),
      ...ids.map(uid => db.prepare('INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)').bind(id, uid)),
      db.prepare('INSERT INTO messages (conversation_id, user_id, author_name, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, me, session.name, message, t),
    ]);
    return json(await conversationDetail(db, id), 201);
  }

  const id = Number(a);
  if (!Number.isInteger(id) || id <= 0) return json({ error: 'Not found' }, 404);
  // Not found (rather than forbidden) for anyone outside the conversation, so ids reveal nothing.
  if (!(await isMember(db, id, me))) return json({ error: 'Not found' }, 404);

  // Open a conversation; opening it marks it read.
  if (!b && method === 'GET') {
    await db.prepare('UPDATE conversation_members SET last_read_at = ? WHERE conversation_id = ? AND user_id = ?').bind(now(), id, me).run();
    return json(await conversationDetail(db, id));
  }

  // Reply: { body }.
  if (!b && method === 'POST') {
    const message = text((await readBody(request)).body, MAX_BODY);
    if (!message) return json({ error: 'Write a message first' }, 400);
    const t = now();
    await db.batch([
      db.prepare('INSERT INTO messages (conversation_id, user_id, author_name, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, me, session.name, message, t),
      db.prepare('UPDATE conversations SET last_message_at = ? WHERE id = ?').bind(t, id),
      // Your own reply counts as reading the conversation, and needs no email to you.
      db.prepare('UPDATE conversation_members SET last_read_at = ?, emailed_through = ? WHERE conversation_id = ? AND user_id = ?').bind(t, t, id, me),
    ]);
    return json(await conversationDetail(db, id), 201);
  }

  // Leave a conversation (it disappears from your list; the others keep it).
  if (b === 'leave' && method === 'POST') {
    await db.prepare('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?').bind(id, me).run();
    const left = await db.prepare('SELECT COUNT(*) AS n FROM conversation_members WHERE conversation_id = ?').bind(id).first<{ n: number }>();
    if (!left?.n) await db.batch([
      db.prepare('DELETE FROM messages WHERE conversation_id = ?').bind(id),
      db.prepare('DELETE FROM conversations WHERE id = ?').bind(id),
    ]);
    return json({ ok: true });
  }

  // Edit or delete your own message: /api/messages/:id/messages/:messageId.
  if (b === 'messages' && c && (method === 'PUT' || method === 'DELETE')) {
    const msg = await db.prepare('SELECT id, user_id FROM messages WHERE id = ? AND conversation_id = ?').bind(Number(c), id).first<{ id: number; user_id: number }>();
    if (!msg) return json({ error: 'Not found' }, 404);
    if (msg.user_id !== me) return json({ error: 'You can only change your own messages' }, 403);
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM messages WHERE id = ?').bind(msg.id).run();
    } else {
      const message = text((await readBody(request)).body, MAX_BODY);
      if (!message) return json({ error: 'A message can’t be empty; delete it instead' }, 400);
      await db.prepare('UPDATE messages SET body = ?, edited_at = ? WHERE id = ?').bind(message, now(), msg.id).run();
    }
    return json(await conversationDetail(db, id));
  }

  return json({ error: 'Not found' }, 404);
}

// ── Message boards ───────────────────────────────────────────────────────────

async function boardUnread(ctx: Ctx, session: Session): Promise<Response> {
  const { db } = ctx;
  const me = session.user_id;
  const out: Partial<Record<BoardHub, number>> = {};
  for (const hub of boardHubsFor(session)) {
    const row = await db.prepare(
      `SELECT
         (SELECT COUNT(*) FROM board_posts p WHERE p.hub = ?1 AND p.user_id <> ?2 AND p.created_at > COALESCE((SELECT last_read_at FROM board_reads WHERE user_id = ?2 AND hub = ?1), ''))
       + (SELECT COUNT(*) FROM board_replies r JOIN board_posts p ON p.id = r.post_id WHERE p.hub = ?1 AND r.user_id <> ?2 AND r.created_at > COALESCE((SELECT last_read_at FROM board_reads WHERE user_id = ?2 AND hub = ?1), '')) AS n`
    ).bind(hub, me).first<{ n: number }>();
    out[hub] = row?.n ?? 0;
  }
  return json(out);
}

async function boardPosts(db: D1Database, hub: BoardHub) {
  const posts = (await db.prepare(
    `SELECT p.id, p.hub, p.user_id, COALESCE(u.name, p.author_name) AS author_name, p.title, p.body, p.pinned, p.created_at, p.edited_at, p.last_activity_at
     FROM board_posts p LEFT JOIN users u ON u.id = p.user_id WHERE p.hub = ? ORDER BY p.pinned DESC, p.last_activity_at DESC`
  ).bind(hub).all<{ id: number }>()).results;
  const replies = (await db.prepare(
    `SELECT r.id, r.post_id, r.user_id, COALESCE(u.name, r.author_name) AS author_name, r.body, r.created_at, r.edited_at
     FROM board_replies r JOIN board_posts p ON p.id = r.post_id LEFT JOIN users u ON u.id = r.user_id
     WHERE p.hub = ? ORDER BY r.created_at, r.id`
  ).bind(hub).all<{ post_id: number }>()).results;
  return posts.map(p => ({ ...p, replies: replies.filter(r => r.post_id === p.id) }));
}

async function handleBoard(ctx: Ctx, session: Session): Promise<Response> {
  const { db, routeParts, method, request } = ctx;
  const me = session.user_id;
  const isAdmin = session.role === 'admin';
  const [, hubPart, a, b, c] = routeParts;
  const hub = hubPart as BoardHub;
  if (!BOARD_HUBS.includes(hub)) return json({ error: 'Not found' }, 404);
  if (!boardHubsFor(session).includes(hub)) return json({ error: 'Forbidden' }, 403);

  if (!a && method === 'GET') return json(await boardPosts(db, hub));

  // Opening the board marks it read.
  if (a === 'read' && method === 'POST') {
    await db.prepare(
      'INSERT INTO board_reads (user_id, hub, last_read_at) VALUES (?, ?, ?) ON CONFLICT(user_id, hub) DO UPDATE SET last_read_at = excluded.last_read_at'
    ).bind(me, hub, now()).run();
    return json({ ok: true });
  }

  // New post: { title, body }.
  if (!a && method === 'POST') {
    const body = await readBody(request);
    const title = text(body.title, MAX_TITLE);
    const content = text(body.body, MAX_BODY);
    if (!title) return json({ error: 'Give the post a title' }, 400);
    const t = now();
    const res = await db.prepare(
      'INSERT INTO board_posts (hub, user_id, author_name, title, body, pinned, created_at, last_activity_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(hub, me, session.name, title, content, isAdmin && body.pinned ? 1 : 0, t, t).run();
    return json({ id: Number(res.meta.last_row_id) }, 201);
  }

  // Replies: POST /board/:hub/:postId/replies, PUT|DELETE /board/:hub/:postId/replies/:replyId.
  const postId = Number(a);
  if (!Number.isInteger(postId) || postId <= 0) return json({ error: 'Not found' }, 404);
  const post = await db.prepare('SELECT id, user_id FROM board_posts WHERE id = ? AND hub = ?').bind(postId, hub).first<{ id: number; user_id: number }>();
  if (!post) return json({ error: 'Not found' }, 404);

  if (b === 'replies') {
    if (!c && method === 'POST') {
      const content = text((await readBody(request)).body, MAX_BODY);
      if (!content) return json({ error: 'Write a reply first' }, 400);
      const t = now();
      await db.batch([
        db.prepare('INSERT INTO board_replies (post_id, user_id, author_name, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(postId, me, session.name, content, t),
        db.prepare('UPDATE board_posts SET last_activity_at = ? WHERE id = ?').bind(t, postId),
      ]);
      return json({ ok: true }, 201);
    }
    const reply = c ? await db.prepare('SELECT id, user_id FROM board_replies WHERE id = ? AND post_id = ?').bind(Number(c), postId).first<{ id: number; user_id: number }>() : null;
    if (!reply) return json({ error: 'Not found' }, 404);
    if (method === 'DELETE') {
      if (reply.user_id !== me && !isAdmin) return json({ error: 'You can only delete your own replies' }, 403);
      await db.prepare('DELETE FROM board_replies WHERE id = ?').bind(reply.id).run();
      return json({ ok: true });
    }
    if (method === 'PUT') {
      if (reply.user_id !== me) return json({ error: 'You can only edit your own replies' }, 403);
      const content = text((await readBody(request)).body, MAX_BODY);
      if (!content) return json({ error: 'A reply can’t be empty; delete it instead' }, 400);
      await db.prepare('UPDATE board_replies SET body = ?, edited_at = ? WHERE id = ?').bind(content, now(), reply.id).run();
      return json({ ok: true });
    }
    return json({ error: 'Method not allowed' }, 405);
  }
  if (b) return json({ error: 'Not found' }, 404);

  if (method === 'DELETE') {
    if (post.user_id !== me && !isAdmin) return json({ error: 'You can only delete your own posts' }, 403);
    await db.batch([
      db.prepare('DELETE FROM board_replies WHERE post_id = ?').bind(postId),
      db.prepare('DELETE FROM board_posts WHERE id = ?').bind(postId),
    ]);
    return json({ ok: true });
  }

  // Edit: { title?, body? } (author only); { pinned } (admins only).
  if (method === 'PUT') {
    const body = await readBody(request);
    const sets: string[] = [];
    const vals: unknown[] = [];
    if ('pinned' in body) {
      if (!isAdmin) return json({ error: 'Only admins can pin posts' }, 403);
      sets.push('pinned = ?'); vals.push(body.pinned ? 1 : 0);
    }
    if ('title' in body || 'body' in body) {
      if (post.user_id !== me) return json({ error: 'You can only edit your own posts' }, 403);
      if ('title' in body) {
        const title = text(body.title, MAX_TITLE);
        if (!title) return json({ error: 'Give the post a title' }, 400);
        sets.push('title = ?'); vals.push(title);
      }
      if ('body' in body) { sets.push('body = ?'); vals.push(text(body.body, MAX_BODY)); }
      sets.push('edited_at = ?'); vals.push(now());
    }
    if (sets.length === 0) return json({ error: 'Nothing to change' }, 400);
    await db.prepare(`UPDATE board_posts SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, postId).run();
    return json({ ok: true });
  }

  return json({ error: 'Method not allowed' }, 405);
}
