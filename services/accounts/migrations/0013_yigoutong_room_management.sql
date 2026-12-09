ALTER TABLE yigoutong_rooms ADD COLUMN owner_membership_id TEXT
  REFERENCES yigoutong_organization_members(membership_id) ON DELETE SET NULL;

CREATE INDEX yigoutong_rooms_owner ON yigoutong_rooms(owner_membership_id);

/* Older rooms have no recorded creator. Elect the earliest active organization member in the room. */
CREATE VIEW yigoutong_room_owners AS
SELECT room.id AS room_id, (
  SELECT member.membership_id
  FROM yigoutong_room_members seat
  JOIN yigoutong_rooms candidate_room ON candidate_room.id = seat.room_id
  JOIN yigoutong_organization_members member ON member.membership_id = seat.membership_id
    AND member.organization_id = candidate_room.organization_id
  JOIN users u ON u.id = member.user_id AND u.disabled = 0
  WHERE seat.room_id = room.id
  ORDER BY (member.membership_id IS candidate_room.owner_membership_id) DESC, member.created_at, member.user_id
  LIMIT 1
) AS membership_id
FROM yigoutong_rooms room;

UPDATE yigoutong_rooms
SET owner_membership_id = (SELECT membership_id FROM yigoutong_room_owners WHERE room_id = yigoutong_rooms.id);

CREATE TRIGGER yigoutong_revoke_room_membership
AFTER DELETE ON yigoutong_room_members
BEGIN
  DELETE FROM yigoutong_deliveries
  WHERE membership_id = OLD.membership_id AND EXISTS (
    SELECT 1 FROM yigoutong_mail mail WHERE mail.id = yigoutong_deliveries.message_id
      AND json_extract(mail.payload, '$.roomId') = OLD.room_id
  );

  UPDATE yigoutong_rooms
  SET owner_membership_id = (SELECT membership_id FROM yigoutong_room_owners WHERE room_id = OLD.room_id)
  WHERE id = OLD.room_id;
END;
