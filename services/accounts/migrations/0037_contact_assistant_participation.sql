/* Keep the single-reader conversations intact. The shared thread has its own
   id so neither room history backfill nor model context can expose old mail. */
CREATE TABLE yigoutong_contact_chat_copy AS SELECT * FROM yigoutong_contact_assistant_rooms;
DROP TRIGGER yigoutong_contact_assistant_private_room;
DROP TABLE yigoutong_contact_assistant_rooms;
CREATE TABLE yigoutong_contact_assistant_rooms (
  room_id TEXT PRIMARY KEY REFERENCES yigoutong_rooms(id) ON DELETE CASCADE,
  requester_membership_id TEXT NOT NULL REFERENCES yigoutong_organization_members(membership_id) ON DELETE CASCADE,
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  shared INTEGER NOT NULL DEFAULT 0 CHECK(shared IN (0,1)),
  UNIQUE (requester_membership_id, owner_user_id, shared)
);
INSERT INTO yigoutong_contact_assistant_rooms(room_id, requester_membership_id, owner_user_id)
SELECT room_id, requester_membership_id, owner_user_id FROM yigoutong_contact_chat_copy;
DROP TABLE yigoutong_contact_chat_copy;

CREATE TRIGGER yigoutong_contact_assistant_private_room BEFORE INSERT ON yigoutong_room_members
WHEN EXISTS (
  SELECT 1 FROM yigoutong_contact_assistant_rooms room
  WHERE room.room_id = NEW.room_id AND room.requester_membership_id <> NEW.membership_id
    AND NOT (room.shared=1 AND EXISTS (
      SELECT 1 FROM yigoutong_organization_members owner
      WHERE owner.membership_id=NEW.membership_id AND owner.user_id=room.owner_user_id
    ))
)
BEGIN
  SELECT RAISE(ABORT, 'Private assistant conversation');
END;

/* Never leave an ordinary group behind if the requester loses membership. */
CREATE TRIGGER yigoutong_contact_assistant_end AFTER DELETE ON yigoutong_contact_assistant_rooms
BEGIN
  DELETE FROM yigoutong_rooms WHERE id=OLD.room_id;
END;
