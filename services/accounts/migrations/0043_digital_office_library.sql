/* Expand the scene constraint in one migration batch. The user key, its
   foreign key, the optimistic revision and the time of entry are unchanged.
   A missing row still means the office. No assignments or grants are edited. */
CREATE TABLE digital_office_presence_v4 (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  venue TEXT NOT NULL CHECK (venue IN ('office', 'mcdonalds', 'theater', 'library')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  updated_at INTEGER NOT NULL
);
INSERT INTO digital_office_presence_v4 (user_id, venue, revision, updated_at)
  SELECT user_id, venue, revision, updated_at FROM digital_office_presence;
DROP TABLE digital_office_presence;
ALTER TABLE digital_office_presence_v4 RENAME TO digital_office_presence;
