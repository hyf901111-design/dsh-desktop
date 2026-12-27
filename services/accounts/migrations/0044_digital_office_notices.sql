-- A stable publication order lets readers page back while new notices arrive.
-- Edits keep their place. Withdrawals remain accessible to administrators.
CREATE TABLE digital_office_notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  organization_id TEXT NOT NULL REFERENCES yigoutong_organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  published_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  withdrawn_at INTEGER
);
CREATE INDEX digital_office_notices_history ON digital_office_notices(organization_id, id DESC);
