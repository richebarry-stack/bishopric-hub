-- Private messages between hub users, and a message board for each hub.
-- Served by functions/api/_lib/messaging.ts; the mailer emails new private messages.

-- A private conversation: the people in it are in conversation_members, and only they can read it.
CREATE TABLE conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  last_message_at TEXT NOT NULL
);

-- last_read_at: when this person last opened the conversation (unread = newer messages from others).
-- emailed_through: the newest message time already covered by an email to this person.
CREATE TABLE conversation_members (
  conversation_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  last_read_at TEXT NOT NULL DEFAULT '',
  emailed_through TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX idx_conversation_members_user ON conversation_members(user_id);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  edited_at TEXT
);
CREATE INDEX idx_messages_conversation ON messages(conversation_id, created_at);

-- Message board posts: hub is 'bh' (Bishopric), 'wc' (Ward Council) or 'yc' (Youth Council).
-- last_activity_at is the post's time or its newest reply's, for ordering and unread counts.
CREATE TABLE board_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hub TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  edited_at TEXT,
  last_activity_at TEXT NOT NULL
);
CREATE INDEX idx_board_posts_hub ON board_posts(hub, last_activity_at);

CREATE TABLE board_replies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  edited_at TEXT
);
CREATE INDEX idx_board_replies_post ON board_replies(post_id, created_at);

-- When each person last opened each hub's board.
CREATE TABLE board_reads (
  user_id INTEGER NOT NULL,
  hub TEXT NOT NULL,
  last_read_at TEXT NOT NULL,
  PRIMARY KEY (user_id, hub)
);
