CREATE TABLE IF NOT EXISTS ework_group_knowledge_presence (
  owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ework_group_knowledge_tasks (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL,
  assistant_id TEXT NOT NULL,
  room_id TEXT NOT NULL,
  requester_membership_id TEXT NOT NULL,
  owner_membership_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  question TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('waiting', 'running', 'answered', 'done')),
  evidence TEXT,
  answer TEXT,
  UNIQUE (message_id, assistant_id),
  FOREIGN KEY (message_id, assistant_id) REFERENCES yigoutong_room_assistant_mentions(message_id, assistant_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS ework_group_knowledge_ready ON ework_group_knowledge_tasks (due_at) WHERE state <> 'done';
CREATE INDEX IF NOT EXISTS ework_group_knowledge_owner ON ework_group_knowledge_tasks (owner_membership_id, due_at) WHERE state = 'waiting';
