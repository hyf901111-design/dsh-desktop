CREATE TABLE IF NOT EXISTS account_client_versions (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  reported_at INTEGER NOT NULL
);
