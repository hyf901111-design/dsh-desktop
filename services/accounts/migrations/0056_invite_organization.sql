-- Existing invitations remain unassigned. A rename preserves the selection,
-- and deleting an organization clears it without invalidating unused codes.
ALTER TABLE admin_invite_metadata ADD COLUMN organization_id TEXT
  REFERENCES yigoutong_organizations(id) ON DELETE SET NULL;
CREATE INDEX admin_invite_organization ON admin_invite_metadata(organization_id)
  WHERE organization_id IS NOT NULL;

-- Run inside the user insert, alongside redeem_invite. A failed membership
-- rolls back both the account and the consumed use. The existing assignment
-- trigger provisions the user's stable messaging identity.
CREATE TRIGGER assign_invite_organization AFTER INSERT ON users
BEGIN
  INSERT INTO yigoutong_org_assignments(organization_id, user_id, created_at)
    SELECT organization_id, NEW.id, NEW.created_at
    FROM admin_invite_metadata
    WHERE invite_hash = NEW.invite_hash AND organization_id IS NOT NULL;
END;
