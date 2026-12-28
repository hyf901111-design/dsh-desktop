-- A layout is independent of purchased finishes. It may reference an
-- organization award by id, never by a copy of its title or issuer.
ALTER TABLE digital_town_looks ADD COLUMN floor TEXT CHECK (
  floor IS NULL OR (json_valid(floor) AND json_type(floor)='object')
);
CREATE TABLE digital_town_awards (
  id TEXT NOT NULL PRIMARY KEY,
  membership_id TEXT NOT NULL REFERENCES yigoutong_org_assignments(membership_id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('cup','certificate','medal')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 40),
  period TEXT NOT NULL,
  note TEXT NOT NULL CHECK (length(note)<=120),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (membership_id,period,title)
) WITHOUT ROWID;
