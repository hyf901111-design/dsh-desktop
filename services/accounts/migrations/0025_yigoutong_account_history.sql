CREATE TABLE yigoutong_history_messages (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  recalled INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE yigoutong_account_history (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL,
  conversation_id TEXT,
  created_at INTEGER,
  room_id TEXT,
  membership_id TEXT,
  private_payload TEXT,
  title TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  UNIQUE (user_id, message_id)
);
CREATE INDEX yigoutong_account_history_feed ON yigoutong_account_history(user_id, seq);
CREATE INDEX yigoutong_account_history_conversation ON yigoutong_account_history(user_id, conversation_id, created_at);
CREATE INDEX yigoutong_account_history_message ON yigoutong_account_history(message_id);

CREATE TABLE yigoutong_history_files (
  user_id TEXT NOT NULL,
  attachment_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  fingerprint TEXT NOT NULL,
  ready INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, attachment_id)
);

CREATE TRIGGER yigoutong_history_save_message AFTER INSERT ON yigoutong_mail
BEGIN
  INSERT OR IGNORE INTO yigoutong_history_messages (id, payload) VALUES (NEW.id, NEW.payload);
  INSERT INTO yigoutong_account_history (user_id, message_id, conversation_id, created_at, room_id, membership_id)
  SELECT member.user_id, NEW.id,
    coalesce('group:' || json_extract(NEW.payload, '$.roomId'), 'direct:' || json_extract(NEW.payload, '$.recipientId')),
    NEW.created_at, json_extract(NEW.payload, '$.roomId'), member.membership_id
  FROM yigoutong_send_receipts receipt
  JOIN yigoutong_organization_members member ON member.membership_id = receipt.sender_membership_id
  WHERE receipt.id = NEW.id
  ON CONFLICT (user_id, message_id) DO UPDATE SET seq = excluded.seq, room_id = excluded.room_id,
    conversation_id = excluded.conversation_id, created_at = excluded.created_at,
    membership_id = excluded.membership_id, private_payload = NULL, title = NULL
  WHERE deleted = 0 AND private_payload IS NOT NULL;
END;

CREATE TRIGGER yigoutong_history_save_audience AFTER INSERT ON yigoutong_deliveries
BEGIN
  INSERT INTO yigoutong_account_history (user_id, message_id, conversation_id, created_at, room_id, membership_id)
  SELECT member.user_id, NEW.message_id,
    coalesce('group:' || json_extract(saved.payload, '$.roomId'), 'direct:' || json_extract(saved.payload, '$.senderId')),
    NEW.created_at, json_extract(saved.payload, '$.roomId'), member.membership_id
  FROM yigoutong_organization_members member CROSS JOIN yigoutong_history_messages saved
  WHERE member.membership_id = NEW.membership_id AND saved.id = NEW.message_id
  ON CONFLICT (user_id, message_id) DO UPDATE SET seq = excluded.seq, room_id = excluded.room_id,
    conversation_id = excluded.conversation_id, created_at = excluded.created_at,
    membership_id = excluded.membership_id, private_payload = NULL, title = NULL
  WHERE deleted = 0 AND private_payload IS NOT NULL;
END;

CREATE TRIGGER yigoutong_history_recall AFTER UPDATE OF recalled_at ON yigoutong_send_receipts
WHEN OLD.recalled_at IS NULL AND NEW.recalled_at IS NOT NULL
BEGIN
  UPDATE yigoutong_history_messages
  SET payload = json_remove(json_set(payload, '$.text', '', '$.mentions', json('[]'), '$.attachments', json('[]')), '$.replyTo', '$.forwarded', '$.forwardedChildren', '$.groupAssignments', '$.recallUntil'),
      recalled = 1
  WHERE id = NEW.id;
  INSERT INTO yigoutong_account_history (user_id, message_id, room_id, membership_id, private_payload, title)
  SELECT user_id, message_id, room_id, membership_id,
    CASE WHEN private_payload IS NOT NULL THEN
      json_remove(json_set(private_payload, '$.recalled', json('true'), '$.text', '', '$.mentions', json('[]'), '$.attachments', json('[]')), '$.replyTo', '$.forwarded', '$.forwardedChildren', '$.groupAssignments', '$.recallUntil')
    END, title
  FROM yigoutong_account_history
  WHERE message_id = NEW.id AND deleted = 0
  ON CONFLICT (user_id, message_id) DO UPDATE SET seq = excluded.seq, private_payload = excluded.private_payload;
END;

CREATE TRIGGER yigoutong_history_revoke_room AFTER DELETE ON yigoutong_room_members
BEGIN
  DELETE FROM yigoutong_account_history
  WHERE room_id = OLD.room_id AND membership_id = OLD.membership_id AND deleted = 0;
END;
