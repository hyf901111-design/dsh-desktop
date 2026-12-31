-- A visit leases a workstation, never an entry in the administrator's seat plan.
-- Leaving the organization invalidates the lease even if the account rejoins.
CREATE TABLE digital_office_desks (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES digital_office_presence(user_id) ON DELETE CASCADE,
  membership_id TEXT NOT NULL REFERENCES yigoutong_org_assignments(membership_id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL,
  area_id TEXT NOT NULL,
  desk_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  UNIQUE (organization_id, area_id, desk_id)
);
CREATE INDEX digital_office_desks_membership ON digital_office_desks(membership_id);

CREATE TRIGGER digital_office_leave_desk AFTER UPDATE OF venue ON digital_office_presence
WHEN NEW.venue <> 'office' BEGIN
  DELETE FROM digital_office_desks WHERE user_id = NEW.user_id;
END;

-- Creating a plan replaces the implicit main office. Later edits only displace
-- guests affected by a new reservation or a change of active area.
CREATE TRIGGER digital_office_first_plan AFTER INSERT ON digital_office_settings BEGIN
  DELETE FROM digital_office_desks WHERE user_id IN (
    SELECT user_id FROM yigoutong_org_assignments WHERE organization_id = NEW.organization_id
  );
END;
CREATE TRIGGER digital_office_reassign_desks AFTER UPDATE OF current_area, areas ON digital_office_settings BEGIN
  DELETE FROM digital_office_desks WHERE EXISTS (
    SELECT 1 FROM yigoutong_org_assignments m
    WHERE m.organization_id = NEW.organization_id AND m.user_id = digital_office_desks.user_id
      AND (OLD.current_area <> NEW.current_area OR EXISTS (
        SELECT 1 FROM json_each(NEW.areas) a, json_each(a.value, '$.seats') pin
        WHERE json_extract(a.value, '$.id') = NEW.current_area
          AND (json_extract(pin.value, '$.memberId') = m.membership_id
            OR json_extract(pin.value, '$.deskId') = digital_office_desks.desk_id)
      ))
  );
END;
