DROP VIEW yigoutong_room_owners;

CREATE VIEW yigoutong_room_owners AS
SELECT room.id AS room_id, (
  SELECT member.membership_id
  FROM yigoutong_room_members seat
  JOIN yigoutong_rooms candidate_room ON candidate_room.id = seat.room_id
  JOIN yigoutong_organization_members member ON member.membership_id = seat.membership_id
  JOIN users u ON u.id = member.user_id AND u.disabled = 0
  WHERE seat.room_id = room.id
  ORDER BY (member.membership_id IS candidate_room.owner_membership_id) DESC, member.created_at, member.user_id
  LIMIT 1
) AS membership_id
FROM yigoutong_rooms room;
