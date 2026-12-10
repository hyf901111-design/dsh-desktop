/* Shared history uses server-accepted messages, including older room mail still retained. */
INSERT OR IGNORE INTO yigoutong_history_messages (id, payload)
SELECT id, payload FROM yigoutong_mail WHERE json_type(payload, '$.roomId') = 'text';

CREATE INDEX yigoutong_history_messages_room
ON yigoutong_history_messages(json_extract(payload, '$.roomId'))
WHERE json_type(payload, '$.roomId') = 'text';

CREATE VIEW yigoutong_shared_room_history AS
SELECT id, json_extract(payload, '$.roomId') AS room_id,
       json_extract(payload, '$.createdAt') AS created_at
FROM yigoutong_history_messages WHERE json_type(payload, '$.roomId') = 'text';

/* Use the account feed for current and future seats without reviving account deletions or replaying deliveries. */
INSERT OR IGNORE INTO yigoutong_account_history (user_id, message_id, conversation_id, created_at, room_id, membership_id)
SELECT member.user_id, saved.id, 'group:' || saved.room_id, saved.created_at, saved.room_id, seat.membership_id
FROM yigoutong_shared_room_history saved
JOIN yigoutong_room_members seat ON seat.room_id = saved.room_id
JOIN yigoutong_organization_members member ON member.membership_id = seat.membership_id
WHERE NOT EXISTS (
  SELECT 1 FROM yigoutong_account_history marker
  WHERE marker.user_id = member.user_id AND marker.message_id = 'conversation-delete:group:' || saved.room_id
    AND marker.created_at >= saved.created_at
);

CREATE TRIGGER yigoutong_history_backfill_room AFTER INSERT ON yigoutong_room_members
BEGIN
  INSERT OR IGNORE INTO yigoutong_account_history (user_id, message_id, conversation_id, created_at, room_id, membership_id)
  SELECT member.user_id, saved.id, 'group:' || saved.room_id, saved.created_at, saved.room_id, NEW.membership_id
  FROM yigoutong_organization_members member
  JOIN yigoutong_shared_room_history saved ON saved.room_id = NEW.room_id
  WHERE member.membership_id = NEW.membership_id AND NOT EXISTS (
    SELECT 1 FROM yigoutong_account_history marker
    WHERE marker.user_id = member.user_id AND marker.message_id = 'conversation-delete:group:' || saved.room_id
      AND marker.created_at >= saved.created_at
  );
END;
