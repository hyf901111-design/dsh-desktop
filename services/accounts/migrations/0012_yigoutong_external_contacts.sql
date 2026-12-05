CREATE TABLE yigoutong_external_contacts (
  owner_membership_id TEXT NOT NULL REFERENCES yigoutong_organization_members(membership_id) ON DELETE CASCADE,
  contact_membership_id TEXT NOT NULL REFERENCES yigoutong_organization_members(membership_id) ON DELETE CASCADE,
  PRIMARY KEY (owner_membership_id, contact_membership_id),
  CHECK (owner_membership_id <> contact_membership_id)
);

CREATE INDEX yigoutong_external_contacts_reverse
  ON yigoutong_external_contacts(contact_membership_id, owner_membership_id);
