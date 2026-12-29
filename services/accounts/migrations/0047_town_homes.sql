-- Each row is one independent neighbourhood. Store only membership ids,
-- lot and blueprint numbers, never profile data, personal contacts, files or an office roster.
CREATE TABLE digital_town_homes (
  organization_id TEXT PRIMARY KEY REFERENCES yigoutong_organizations(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  lots TEXT NOT NULL CHECK (json_valid(lots) AND json_type(lots)='array'),
  updated_at INTEGER NOT NULL
);
