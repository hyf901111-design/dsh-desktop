-- A paid item is a permanent, account-bound entitlement. This ledger is
-- separate so that the existing upload/day and house-level checks stay intact.
CREATE TABLE digital_town_purchases (
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item TEXT NOT NULL CHECK (length(item) BETWEEN 1 AND 32),
  cost INTEGER NOT NULL CHECK (cost > 0),
  bought_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (owner_id, item)
) WITHOUT ROWID;

-- A decoration belongs to a membership, never to the number on the plot.
-- An empty scope is a private house for a person with no memberships.
CREATE TABLE digital_town_looks (
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  starter TEXT,
  look TEXT NOT NULL CHECK (json_valid(look) AND json_type(look) = 'object'),
  revision INTEGER NOT NULL CHECK (revision > 0),
  PRIMARY KEY (owner_id, scope)
) WITHOUT ROWID;

CREATE TRIGGER digital_town_forget_house AFTER DELETE ON yigoutong_org_assignments
BEGIN
  DELETE FROM digital_town_looks WHERE owner_id=OLD.user_id AND scope=OLD.membership_id;
END;
