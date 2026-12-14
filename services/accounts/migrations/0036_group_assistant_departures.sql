CREATE TABLE IF NOT EXISTS yigoutong_room_assistant_departures (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES yigoutong_rooms(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK(reason IN ('removed', 'deleted')),
  people TEXT NOT NULL,
  audience TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS yigoutong_assistant_departures_room
  ON yigoutong_room_assistant_departures(room_id, created_at, id);
CREATE INDEX IF NOT EXISTS yigoutong_assistant_departures_expiry
  ON yigoutong_room_assistant_departures(created_at);

CREATE TRIGGER IF NOT EXISTS yigoutong_assistant_snapshot_before_delete
BEFORE UPDATE OF payload ON yigoutong_assistant_sync
WHEN NEW.kind='profile' AND NEW.payload IS NULL AND OLD.payload IS NOT NULL
BEGIN
  UPDATE yigoutong_room_assistants
  SET name=coalesce(json_extract(OLD.payload, '$.name'), name),
      character=coalesce(json_extract(OLD.payload, '$.character'), character)
  WHERE profile_id=OLD.assistant_id AND owner_membership_id IN (
    SELECT membership_id FROM yigoutong_organization_members WHERE user_id=OLD.user_id
  );
END;

CREATE TRIGGER IF NOT EXISTS yigoutong_assistant_departure
AFTER DELETE ON yigoutong_room_assistants
BEGIN
  INSERT INTO yigoutong_room_assistant_departures (id, room_id, created_at, reason, people, audience)
  SELECT lower(hex(randomblob(16))), OLD.room_id, CAST(unixepoch('subsec') * 1000 AS INTEGER),
    CASE WHEN profile.kind IS NOT NULL AND profile.payload IS NULL THEN 'deleted' ELSE 'removed' END,
    json_array(json_object('id', OLD.id,
      'name', coalesce(nullif(trim(u.display_name), ''), u.username) || '的' || coalesce(json_extract(profile.payload, '$.name'), OLD.name),
      'assistantCharacter', coalesce(json_extract(profile.payload, '$.character'), OLD.character))),
    (SELECT json_group_array(membership_id) FROM yigoutong_room_members WHERE room_id=OLD.room_id)
  FROM yigoutong_room_members seat
  JOIN yigoutong_organization_members m ON m.membership_id=seat.membership_id
  JOIN users u ON u.id=m.user_id
  LEFT JOIN yigoutong_assistant_sync profile ON profile.user_id=m.user_id
    AND profile.kind='profile' AND profile.assistant_id=OLD.profile_id
  WHERE seat.room_id=OLD.room_id AND seat.membership_id=OLD.owner_membership_id
    AND NOT EXISTS (SELECT 1 FROM yigoutong_contact_assistant_rooms WHERE room_id=OLD.room_id);
END;
