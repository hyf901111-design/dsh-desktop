CREATE INDEX IF NOT EXISTS yigoutong_room_assistants_owner_profile
  ON yigoutong_room_assistants(owner_membership_id, profile_id);

CREATE TRIGGER IF NOT EXISTS yigoutong_assistant_delete_seats_on_insert
AFTER INSERT ON yigoutong_assistant_sync
WHEN NEW.kind = 'profile' AND NEW.payload IS NULL
BEGIN
  DELETE FROM yigoutong_room_assistants
  WHERE profile_id = NEW.assistant_id AND owner_membership_id IN (
    SELECT membership_id FROM yigoutong_organization_members WHERE user_id = NEW.user_id
  );
END;

CREATE TRIGGER IF NOT EXISTS yigoutong_assistant_delete_seats_on_update
AFTER UPDATE OF payload ON yigoutong_assistant_sync
WHEN NEW.kind = 'profile' AND NEW.payload IS NULL
BEGIN
  DELETE FROM yigoutong_room_assistants
  WHERE profile_id = NEW.assistant_id AND owner_membership_id IN (
    SELECT membership_id FROM yigoutong_organization_members WHERE user_id = NEW.user_id
  );
END;

DELETE FROM yigoutong_room_assistants
WHERE (owner_membership_id, profile_id) IN (
  SELECT m.membership_id, p.assistant_id
  FROM yigoutong_assistant_sync p JOIN yigoutong_organization_members m ON m.user_id = p.user_id
  WHERE p.kind = 'profile' AND p.payload IS NULL
);
