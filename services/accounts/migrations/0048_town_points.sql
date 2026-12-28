CREATE TABLE digital_town_points (
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receipt TEXT NOT NULL,
  delta INTEGER NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (owner_id, receipt),
  CHECK ((level = 1 AND delta > 0 AND length(receipt) = 64) OR
         (level IN (2,3) AND delta < 0 AND receipt = 'build:' || level))
) WITHOUT ROWID;

CREATE INDEX digital_town_today ON digital_town_points(owner_id, created_at) WHERE delta > 0;
CREATE INDEX digital_town_grade ON digital_town_points(owner_id, level) WHERE level > 1;
