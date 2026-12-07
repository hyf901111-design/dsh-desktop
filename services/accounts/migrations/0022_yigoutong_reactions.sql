ALTER TABLE yigoutong_send_receipts ADD COLUMN reaction_room TEXT;

UPDATE yigoutong_send_receipts
SET reaction_room = (
  SELECT coalesce(json_extract(mail.payload, '$.roomId'), '') FROM yigoutong_mail mail
  WHERE mail.id = yigoutong_send_receipts.id
)
WHERE EXISTS (SELECT 1 FROM yigoutong_mail mail WHERE mail.id = yigoutong_send_receipts.id);

CREATE TABLE yigoutong_message_reactions (
  message_id TEXT NOT NULL REFERENCES yigoutong_send_receipts(id) ON DELETE CASCADE,
  membership_id TEXT NOT NULL REFERENCES yigoutong_organization_members(membership_id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, membership_id, emoji)
);
