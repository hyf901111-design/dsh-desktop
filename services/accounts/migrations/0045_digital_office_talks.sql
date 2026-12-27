-- A booking is independent of the live host and never grants stage access.
CREATE TABLE digital_office_talks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  organization_id TEXT NOT NULL REFERENCES yigoutong_organizations(id) ON DELETE CASCADE,
  area_id TEXT NOT NULL,
  reservation_id TEXT UNIQUE,
  owner_member TEXT,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  speaker TEXT NOT NULL CHECK (length(speaker) BETWEEN 1 AND 48),
  starts_at INTEGER NOT NULL CHECK (starts_at % 60 = 0),
  ends_at INTEGER NOT NULL CHECK (ends_at > starts_at AND ends_at % 60 = 0),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  withdrawn_at INTEGER,
  change_id TEXT NOT NULL UNIQUE,
  change_kind TEXT NOT NULL CHECK (change_kind IN ('publish','reserve','edit','withdraw','restore'))
);
CREATE INDEX digital_office_talks_calendar ON digital_office_talks(organization_id,area_id,starts_at,ends_at) WHERE withdrawn_at IS NULL;
-- One receipt per addressee and slot. A change advances the same card.
CREATE TABLE digital_office_talk_inbox (
  talk_id INTEGER NOT NULL REFERENCES digital_office_talks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  membership_id TEXT NOT NULL,
  read_revision INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(talk_id,user_id)
);
CREATE INDEX digital_office_talk_inbox_user ON digital_office_talk_inbox(user_id,talk_id);
