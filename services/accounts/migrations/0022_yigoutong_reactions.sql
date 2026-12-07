ALTER TABLE yigoutong_send_receipts ADD COLUMN reaction_room TEXT;

UPDATE yigoutong_send_receipts
SET reaction_room = (
  SELECT coalesce(json_extract(mail.payload, '$.roomId'), '') FROM yigoutong_mail mail
  WHERE mail.id = yigoutong_send_receipts.id
)
WHERE EXISTS (SELECT 1 FROM yigoutong_mail mail WHERE mail.id = yigoutong_send_receipts.id);

CREATE INDEX IF NOT EXISTS yigoutong_room_assistant_mentions_reply
ON yigoutong_room_assistant_mentions(reply_id) WHERE reply_id IS NOT NULL;

WITH agent_messages AS (
  SELECT message_id AS id, room_id FROM yigoutong_room_assistant_mentions
  UNION
  SELECT reply_id AS id, room_id FROM yigoutong_room_assistant_mentions WHERE reply_id IS NOT NULL
)
UPDATE yigoutong_send_receipts AS receipt
SET reaction_room = agent_messages.room_id
FROM agent_messages
WHERE receipt.id = agent_messages.id AND receipt.reaction_room IS NULL;

CREATE TABLE yigoutong_message_reactions (
  message_id TEXT NOT NULL REFERENCES yigoutong_send_receipts(id) ON DELETE CASCADE,
  membership_id TEXT NOT NULL REFERENCES yigoutong_organization_members(membership_id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, membership_id, emoji)
);
