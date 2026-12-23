// Private messages and hub message boards, against the real router and migrations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from './helpers/apiHarness';
import { boardHubsFor, canMessage } from '../shared/messaging';

test('who can message and which boards each account opens', () => {
  assert.deepEqual(boardHubsFor({ role: 'member', hub: 'both' }), ['bh', 'wc', 'yc']);
  assert.deepEqual(boardHubsFor({ role: 'member', hub: 'wc' }), ['wc', 'yc']);
  assert.deepEqual(boardHubsFor({ role: 'member', hub: 'yc' }), ['yc']);
  assert.deepEqual(boardHubsFor({ role: 'member', hub: 'cal' }), []);
  assert.deepEqual(boardHubsFor({ role: 'guest', hub: 'yc' }), []);
  assert.equal(canMessage({ role: 'member', hub: 'cal' }), true);
  assert.equal(canMessage({ role: 'guest', hub: 'yc' }), false);
});

test('private messages: only the people in a conversation can read it, admins included', async () => {
  const api = createApi();
  const a = api.addUser({ name: 'Dana Sample', hub: 'both' });
  const b = api.addUser({ name: 'Jo Example', hub: 'wc' });
  const c = api.addUser({ name: 'Lee Example', hub: 'yc' });
  const admin = api.addUser({ name: 'Casey Tester', role: 'admin', hub: 'both' });
  const bId = (await api.call('GET', '/api/messages/users', { user: a })).data.find((u: { name: string }) => u.name === 'Jo Example').id;
  const cId = (await api.call('GET', '/api/messages/users', { user: a })).data.find((u: { name: string }) => u.name === 'Lee Example').id;

  const started = await api.call('POST', '/api/messages', { user: a, body: { recipient_ids: [bId, cId], subject: 'Plans', body: 'Hello both' } });
  assert.equal(started.status, 201);
  const id = started.data.id;
  assert.equal(started.data.members.length, 3);

  assert.equal((await api.call('GET', '/api/messages/unread', { user: b })).data.count, 1);
  assert.equal((await api.call('GET', '/api/messages/unread', { user: a })).data.count, 0);

  // Outsiders, admins included, can't see or reply to it.
  assert.equal((await api.call('GET', `/api/messages/${id}`, { user: admin })).status, 404);
  assert.equal((await api.call('POST', `/api/messages/${id}`, { user: admin, body: { body: 'hi' } })).status, 404);
  assert.equal((await api.call('GET', '/api/messages', { user: admin })).data.length, 0);

  // Reading it clears the unread count; a reply makes it unread for the others.
  assert.equal((await api.call('GET', `/api/messages/${id}`, { user: b })).data.messages.length, 1);
  assert.equal((await api.call('GET', '/api/messages/unread', { user: b })).data.count, 0);
  await new Promise(r => setTimeout(r, 5)); // times are to the millisecond
  const replied = await api.call('POST', `/api/messages/${id}`, { user: c, body: { body: 'Sounds good' } });
  assert.equal(replied.data.messages.length, 2);
  assert.equal((await api.call('GET', '/api/messages/unread', { user: a })).data.count, 1);
  assert.equal((await api.call('GET', '/api/messages/unread', { user: b })).data.count, 1);

  // Only the author can edit or delete a message.
  const firstId = replied.data.messages[0].id;
  assert.equal((await api.call('PUT', `/api/messages/${id}/messages/${firstId}`, { user: b, body: { body: 'changed' } })).status, 403);
  const edited = await api.call('PUT', `/api/messages/${id}/messages/${firstId}`, { user: a, body: { body: 'Hello, both' } });
  assert.equal(edited.data.messages[0].body, 'Hello, both');
  assert.ok(edited.data.messages[0].edited_at);
  assert.equal((await api.call('DELETE', `/api/messages/${id}/messages/${firstId}`, { user: a })).data.messages.length, 1);

  // Leaving takes it off your list; the others keep it.
  await api.call('POST', `/api/messages/${id}/leave`, { user: b });
  assert.equal((await api.call('GET', '/api/messages', { user: b })).data.length, 0);
  assert.equal((await api.call('GET', `/api/messages/${id}`, { user: b })).status, 404);
  assert.equal((await api.call('GET', '/api/messages', { user: a })).data.length, 1);
});

test('private messages: guests are refused, and recipients must be hub users', async () => {
  const api = createApi();
  const a = api.addUser({ hub: 'both' });
  const guest = api.addUser({ role: 'guest', hub: 'yc', church_role: 'yc' });
  assert.equal((await api.call('GET', '/api/messages', { user: guest })).status, 403);
  assert.equal((await api.call('POST', '/api/messages', { user: a, body: { recipient_ids: [guest.id], body: 'x' } })).status, 400);
  assert.equal((await api.call('POST', '/api/messages', { user: a, body: { recipient_ids: [], body: 'x' } })).status, 400);
  assert.equal((await api.call('POST', '/api/messages', { user: a, body: { recipient_ids: [9999], body: 'x' } })).status, 400);
});

test('message boards: hub access, replies, unread counts, author and admin rights', async () => {
  const api = createApi();
  const bishopric = api.addUser({ name: 'Dana Sample', hub: 'both' });
  const wc = api.addUser({ name: 'Jo Example', hub: 'wc' });
  const yc = api.addUser({ name: 'Lee Example', hub: 'yc' });
  const admin = api.addUser({ name: 'Casey Tester', role: 'admin', hub: 'both' });
  const cal = api.addUser({ hub: 'cal', church_role: 'Ward Bulletin Specialist' });

  // Each board is open to whoever can open its hub.
  assert.equal((await api.call('GET', '/api/board/bh', { user: wc })).status, 403);
  assert.equal((await api.call('GET', '/api/board/wc', { user: yc })).status, 403);
  assert.equal((await api.call('GET', '/api/board/yc', { user: cal })).status, 403);
  assert.equal((await api.call('GET', '/api/board/yc', { user: wc })).status, 200);
  assert.equal((await api.call('GET', '/api/board/zz', { user: bishopric })).status, 404);

  // Ward Council users post on their board even though much of their hub is read-only.
  const post = await api.call('POST', '/api/board/wc', { user: wc, body: { title: 'Service project', body: 'Saturday at 9' } });
  assert.equal(post.status, 201);
  const postId = post.data.id;
  assert.deepEqual((await api.call('GET', '/api/board-unread', { user: bishopric })).data, { bh: 0, wc: 1, yc: 0 });
  assert.equal((await api.call('POST', `/api/board/wc/${postId}/replies`, { user: bishopric, body: { body: 'I can help' } })).status, 201);
  assert.equal((await api.call('GET', '/api/board-unread', { user: wc })).data.wc, 1);
  await api.call('POST', '/api/board/wc/read', { user: wc });
  assert.equal((await api.call('GET', '/api/board-unread', { user: wc })).data.wc, 0);

  const listed = (await api.call('GET', '/api/board/wc', { user: wc })).data;
  assert.equal(listed[0].replies.length, 1);
  const replyId = listed[0].replies[0].id;

  // Authors edit their own; others can't, and only admins pin.
  assert.equal((await api.call('PUT', `/api/board/wc/${postId}`, { user: bishopric, body: { title: 'Mine now' } })).status, 403);
  assert.equal((await api.call('PUT', `/api/board/wc/${postId}`, { user: wc, body: { pinned: true } })).status, 403);
  assert.equal((await api.call('PUT', `/api/board/wc/${postId}`, { user: wc, body: { title: 'Service project (updated)' } })).status, 200);
  assert.equal((await api.call('PUT', `/api/board/wc/${postId}`, { user: admin, body: { pinned: true } })).status, 200);
  assert.equal((await api.call('PUT', `/api/board/wc/${postId}/replies/${replyId}`, { user: wc, body: { body: 'x' } })).status, 403);
  assert.equal((await api.call('DELETE', `/api/board/wc/${postId}/replies/${replyId}`, { user: wc })).status, 403);
  const after = (await api.call('GET', '/api/board/wc', { user: wc })).data[0];
  assert.equal(after.title, 'Service project (updated)');
  assert.equal(after.pinned, 1);

  // A post can't be reached through another hub's board.
  assert.equal((await api.call('DELETE', `/api/board/yc/${postId}`, { user: admin })).status, 404);
  // Admins can delete anything on a board; it takes the replies with it.
  assert.equal((await api.call('DELETE', `/api/board/wc/${postId}`, { user: admin })).status, 200);
  assert.equal((await api.call('GET', '/api/board/wc', { user: wc })).data.length, 0);
});

test('mailer: one email per new private message, naming the sender but not the text', async () => {
  const { sendMessageAlerts } = await import('../workers/mailer/src/index');
  const api = createApi();
  const a = api.addUser({ name: 'Dana Sample', hub: 'both' });
  const b = api.addUser({ name: 'Jo Example', hub: 'wc', email: 'jo@example.test' });
  const c = api.addUser({ name: 'Lee Example', hub: 'yc', email: 'lee@example.test' });
  api.DB.raw.prepare('UPDATE users SET email_notifications = 0 WHERE id = ?').run(c.id);
  const sent: { to: string; subject: string; text: string }[] = [];
  const env = {
    DB: api.DB, HUB_BASE_URL: 'https://hub.test', FROM_ADDRESS: 'hub@example.test', FROM_NAME: 'Hub', MAILER_MODE: 'live',
    EMAIL: { send: async (m: { to: string; subject: string; text: string }) => { sent.push(m); } },
  } as unknown as Parameters<typeof sendMessageAlerts>[0];

  const conv = await api.call('POST', '/api/messages', { user: a, body: { recipient_ids: [b.id, c.id], subject: 'About the Sample family', body: 'Secret details' } });
  await sendMessageAlerts(env, true);
  assert.equal(sent.length, 1); // Lee turned email notifications off
  assert.equal(sent[0].to, 'jo@example.test');
  assert.match(sent[0].subject, /Dana Sample/);
  assert.match(sent[0].text, new RegExp(`/messages\\?c=${conv.data.id}`));
  assert.doesNotMatch(sent[0].text, /Secret details|Sample family/);

  // Already emailed: nothing more until a new message, and nothing once it's been read.
  await sendMessageAlerts(env, true);
  assert.equal(sent.length, 1);
  await api.call('POST', `/api/messages/${conv.data.id}`, { user: a, body: { body: 'One more' } });
  await api.call('GET', `/api/messages/${conv.data.id}`, { user: b });
  await sendMessageAlerts(env, true);
  assert.equal(sent.length, 1);
  // Times are to the millisecond: let the clock move past Jo's read first.
  await new Promise(r => setTimeout(r, 5));
  await api.call('POST', `/api/messages/${conv.data.id}`, { user: a, body: { body: 'And another' } });
  await sendMessageAlerts(env, true);
  assert.equal(sent.length, 2);
});
