/* Keep the existing per-user seat as the stable identity for rooms and mail. */
CREATE TABLE yigoutong_org_assignments (
  organization_id TEXT NOT NULL REFERENCES yigoutong_organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  membership_id TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))) UNIQUE,
  PRIMARY KEY (organization_id, user_id)
);
CREATE INDEX yigoutong_org_assignments_user
  ON yigoutong_org_assignments(user_id, organization_id);

INSERT INTO yigoutong_org_assignments (organization_id, user_id, created_at, membership_id)
SELECT organization_id, user_id, created_at, membership_id FROM yigoutong_organization_members;

DROP TRIGGER yigoutong_membership_identity_is_immutable;
CREATE TRIGGER yigoutong_membership_identity_is_immutable
BEFORE UPDATE OF user_id, organization_id, membership_id ON yigoutong_organization_members
WHEN OLD.user_id <> NEW.user_id OR OLD.membership_id <> NEW.membership_id
  OR (OLD.organization_id <> NEW.organization_id AND NOT EXISTS (
    SELECT 1 FROM yigoutong_org_assignments
    WHERE user_id = NEW.user_id AND organization_id = NEW.organization_id
  ))
BEGIN
  SELECT RAISE(ABORT, 'REPLACE_MEMBERSHIP_TO_CHANGE_ORGANIZATION');
END;

CREATE TRIGGER yigoutong_create_assignment_for_seat
AFTER INSERT ON yigoutong_organization_members
BEGIN
  INSERT INTO yigoutong_org_assignments(organization_id, user_id, created_at, membership_id)
  VALUES (NEW.organization_id, NEW.user_id, NEW.created_at, NEW.membership_id)
  ON CONFLICT(organization_id, user_id) DO NOTHING;
END;

CREATE TRIGGER yigoutong_create_seat_for_first_assignment
AFTER INSERT ON yigoutong_org_assignments
BEGIN
  INSERT INTO yigoutong_organization_members(organization_id, user_id, created_at, membership_id)
  VALUES (NEW.organization_id, NEW.user_id, NEW.created_at, NEW.membership_id)
  ON CONFLICT(user_id) DO NOTHING;
END;

CREATE TRIGGER yigoutong_remove_assignments_for_deleted_seat
AFTER DELETE ON yigoutong_organization_members
BEGIN
  DELETE FROM yigoutong_org_assignments WHERE user_id = OLD.user_id;
END;

CREATE TRIGGER yigoutong_update_seat_after_assignment_removal
AFTER DELETE ON yigoutong_org_assignments
BEGIN
  DELETE FROM yigoutong_room_members
  WHERE membership_id = (SELECT membership_id FROM yigoutong_organization_members WHERE user_id = OLD.user_id)
    AND room_id IN (SELECT id FROM yigoutong_rooms WHERE organization_id = OLD.organization_id);
  UPDATE yigoutong_organization_members
  SET organization_id = (
    SELECT organization_id FROM yigoutong_org_assignments WHERE user_id = OLD.user_id
    ORDER BY created_at, organization_id LIMIT 1
  )
  WHERE user_id = OLD.user_id AND organization_id = OLD.organization_id
    AND EXISTS (SELECT 1 FROM yigoutong_org_assignments WHERE user_id = OLD.user_id);
  DELETE FROM yigoutong_organization_members
  WHERE user_id = OLD.user_id AND NOT EXISTS (
    SELECT 1 FROM yigoutong_org_assignments WHERE user_id = OLD.user_id
  );
END;

/* Rehome surviving seats before the organization foreign key can cascade. */
CREATE TRIGGER yigoutong_remove_assignments_before_organization
BEFORE DELETE ON yigoutong_organizations
BEGIN
  DELETE FROM yigoutong_org_assignments WHERE organization_id = OLD.id;
END;
