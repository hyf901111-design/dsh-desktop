/* One compare-and-swap revision covers all areas and the current selection.
   The saved plans contain membership references only, never agent profiles. */
CREATE TABLE digital_office_settings (
  organization_id TEXT PRIMARY KEY REFERENCES yigoutong_organizations(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision > 0),
  current_area TEXT NOT NULL,
  areas TEXT NOT NULL CHECK (json_valid(areas) AND json_type(areas) = 'array'),
  updated_at INTEGER NOT NULL
);
