CREATE TABLE IF NOT EXISTS ework_cloud_knowledge_files (
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  folder TEXT NOT NULL DEFAULT '',
  size INTEGER NOT NULL,
  content TEXT NOT NULL,
  truncated INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('uploading', 'ready', 'deleting')),
  PRIMARY KEY (owner_id, id)
);

CREATE INDEX IF NOT EXISTS ework_cloud_knowledge_catalog
ON ework_cloud_knowledge_files (owner_id, updated_at DESC, id) WHERE state = 'ready';

CREATE INDEX IF NOT EXISTS ework_cloud_knowledge_cleanup
ON ework_cloud_knowledge_files (updated_at) WHERE state <> 'ready';
