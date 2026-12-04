CREATE TABLE yigoutong_organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE yigoutong_organization_members (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES yigoutong_organizations(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  membership_id TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))) UNIQUE
);
CREATE INDEX yigoutong_organization_members_org
  ON yigoutong_organization_members(organization_id, user_id);

CREATE TABLE yigoutong_rooms (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES yigoutong_organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  creation_id TEXT NOT NULL
);
CREATE INDEX yigoutong_rooms_org ON yigoutong_rooms(organization_id);

CREATE TABLE yigoutong_room_members (
  room_id TEXT NOT NULL REFERENCES yigoutong_rooms(id) ON DELETE CASCADE,
  membership_id TEXT NOT NULL REFERENCES yigoutong_organization_members(membership_id) ON DELETE CASCADE,
  PRIMARY KEY (room_id, membership_id)
);
CREATE INDEX yigoutong_room_members_membership
  ON yigoutong_room_members(membership_id, room_id);

CREATE TABLE yigoutong_send_receipts (
  id TEXT PRIMARY KEY,
  sender_membership_id TEXT NOT NULL REFERENCES yigoutong_organization_members(membership_id) ON DELETE CASCADE,
  attempt_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX yigoutong_send_receipts_expiry ON yigoutong_send_receipts(expires_at);
CREATE INDEX yigoutong_send_receipts_sender ON yigoutong_send_receipts(sender_membership_id);

CREATE TABLE yigoutong_mail (
  id TEXT PRIMARY KEY REFERENCES yigoutong_send_receipts(id) ON DELETE CASCADE,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX yigoutong_mail_expiry ON yigoutong_mail(expires_at);

CREATE TABLE yigoutong_deliveries (
  message_id TEXT NOT NULL REFERENCES yigoutong_mail(id) ON DELETE CASCADE,
  membership_id TEXT NOT NULL REFERENCES yigoutong_organization_members(membership_id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, membership_id)
);
CREATE INDEX yigoutong_deliveries_inbox
  ON yigoutong_deliveries(membership_id, created_at, message_id);

/* Keep the object key until the private R2 object has been deleted. */
CREATE TABLE yigoutong_attachments (
  id TEXT PRIMARY KEY,
  owner_membership_id TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  fingerprint TEXT NOT NULL,
  ready INTEGER NOT NULL DEFAULT 0 CHECK (ready IN (0, 1)),
  message_id TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX yigoutong_attachments_expiry ON yigoutong_attachments(expires_at);
CREATE INDEX yigoutong_attachments_owner ON yigoutong_attachments(owner_membership_id);
CREATE INDEX yigoutong_attachments_message ON yigoutong_attachments(message_id);

CREATE TRIGGER yigoutong_drop_acknowledged_mail
AFTER DELETE ON yigoutong_deliveries
WHEN NOT EXISTS (SELECT 1 FROM yigoutong_deliveries WHERE message_id = OLD.message_id)
BEGIN
  UPDATE yigoutong_attachments SET expires_at = 0 WHERE message_id = OLD.message_id;
  DELETE FROM yigoutong_mail WHERE id = OLD.message_id;
END;

CREATE TRIGGER yigoutong_expire_revoked_uploads
AFTER DELETE ON yigoutong_organization_members
BEGIN
  UPDATE yigoutong_attachments
  SET expires_at = CASE WHEN ready = 1 THEN 0 ELSE MIN(expires_at, (unixepoch() + 300) * 1000) END
  WHERE owner_membership_id = OLD.membership_id;
END;

CREATE TRIGGER yigoutong_membership_identity_is_immutable
BEFORE UPDATE OF user_id, organization_id, membership_id ON yigoutong_organization_members
WHEN OLD.user_id <> NEW.user_id OR OLD.organization_id <> NEW.organization_id
  OR OLD.membership_id <> NEW.membership_id
BEGIN
  SELECT RAISE(ABORT, 'REPLACE_MEMBERSHIP_TO_CHANGE_ORGANIZATION');
END;
