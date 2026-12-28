-- Preserve the legacy allocator's lots for rollback. They are not evidence
-- that a user chose to build. Only confirmed choices live in built_lots.
ALTER TABLE digital_town_homes ADD COLUMN built_lots TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(built_lots) AND json_type(built_lots) = 'array');

-- Accounts without an organisation have isolated maps, never a shared pool.
CREATE TABLE digital_town_private_homes (
  owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  lot INTEGER NOT NULL CHECK (lot BETWEEN 1 AND 120 OR lot BETWEEN 1200001 AND 1200012),
  built_at INTEGER NOT NULL DEFAULT (unixepoch())
);
