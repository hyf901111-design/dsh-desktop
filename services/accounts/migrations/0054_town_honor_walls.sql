-- An empty table means nobody has a wall. Awards and saved layouts are
-- independent, so withdrawing display permission does not delete either.
CREATE TABLE digital_town_honor_walls (
  membership_id TEXT NOT NULL PRIMARY KEY REFERENCES yigoutong_org_assignments(membership_id) ON DELETE CASCADE,
  enabled_at INTEGER NOT NULL DEFAULT (unixepoch())
) WITHOUT ROWID;
