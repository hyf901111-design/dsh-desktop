ALTER TABLE yigoutong_room_assistant_mentions ADD COLUMN correction INTEGER NOT NULL DEFAULT 0 CHECK (correction IN (0, 1));

CREATE UNIQUE INDEX yigoutong_room_assistant_one_reply_per_round
  ON yigoutong_room_assistant_mentions(room_id, assistant_id, COALESCE(root_message_id, message_id), correction);
DROP INDEX yigoutong_room_assistant_one_reply_per_turn;
