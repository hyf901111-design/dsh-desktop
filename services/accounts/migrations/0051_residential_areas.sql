-- The first twelve sites keep their original keys. Each now anchors
-- a street plan with twenty-three additional building lots.
CREATE TABLE digital_town_private_addresses (
  owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  lot INTEGER NOT NULL CHECK (lot BETWEEN 1 AND 120 OR lot BETWEEN 1200001 AND 1200288),
  built_at INTEGER NOT NULL DEFAULT (unixepoch())
);
INSERT INTO digital_town_private_addresses (owner_id, lot, built_at)
  SELECT owner_id, lot, built_at FROM digital_town_private_homes;
DROP TABLE digital_town_private_homes;
ALTER TABLE digital_town_private_addresses RENAME TO digital_town_private_homes;
