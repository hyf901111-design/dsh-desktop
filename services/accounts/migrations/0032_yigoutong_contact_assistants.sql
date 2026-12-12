CREATE TABLE yigoutong_contact_assistant_rooms (
  room_id TEXT PRIMARY KEY REFERENCES yigoutong_rooms(id) ON DELETE CASCADE,
  requester_membership_id TEXT NOT NULL REFERENCES yigoutong_organization_members(membership_id) ON DELETE CASCADE,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (requester_membership_id, owner_user_id)
);

CREATE TRIGGER yigoutong_contact_assistant_private_room BEFORE INSERT ON yigoutong_room_members
WHEN EXISTS (
  SELECT 1 FROM yigoutong_contact_assistant_rooms room
  WHERE room.room_id = NEW.room_id AND room.requester_membership_id <> NEW.membership_id
)
BEGIN
  SELECT RAISE(ABORT, 'Private assistant conversation');
END;
