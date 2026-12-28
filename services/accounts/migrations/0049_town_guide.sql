-- Only the organization's published guide and draft entries. No questions,
-- resident names, documents or previous model turns are persisted here.
CREATE TABLE digital_town_guide (
  organization_id TEXT PRIMARY KEY REFERENCES yigoutong_organizations(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  entries TEXT NOT NULL CHECK (json_valid(entries) AND json_type(entries)='array'),
  updated_at INTEGER NOT NULL
);
