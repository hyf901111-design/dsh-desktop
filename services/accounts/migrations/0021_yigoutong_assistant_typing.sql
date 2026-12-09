ALTER TABLE yigoutong_room_assistant_mentions ADD COLUMN typing_until INTEGER;
ALTER TABLE yigoutong_room_assistant_mentions ADD COLUMN root_message_id TEXT;
ALTER TABLE yigoutong_send_receipts ADD COLUMN assistant_mentions TEXT;

CREATE INDEX yigoutong_room_assistant_typing_active
  ON yigoutong_room_assistant_mentions(room_id, typing_until)
  WHERE reply_id IS NULL AND typing_until IS NOT NULL;

CREATE UNIQUE INDEX yigoutong_room_assistant_one_reply_per_turn
  ON yigoutong_room_assistant_mentions(room_id, assistant_id, COALESCE(root_message_id, message_id));
