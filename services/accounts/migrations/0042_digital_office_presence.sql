/* One account has one chosen scene across organizations, devices and sessions.
   An absent row means the office. Reading a scene never changes this choice. */
CREATE TABLE digital_office_presence (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  venue TEXT NOT NULL CHECK (venue IN ('office', 'mcdonalds', 'theater')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  updated_at INTEGER NOT NULL
);
