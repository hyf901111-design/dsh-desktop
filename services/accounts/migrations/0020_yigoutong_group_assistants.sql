CREATE TABLE IF NOT EXISTS yigoutong_room_assistants (
  room_id TEXT NOT NULL,
  owner_membership_id TEXT NOT NULL,
  id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  name TEXT NOT NULL,
  character TEXT NOT NULL,
  PRIMARY KEY (room_id, id),
  UNIQUE (room_id, owner_membership_id, profile_id),
  FOREIGN KEY (room_id, owner_membership_id)
    REFERENCES yigoutong_room_members(room_id, membership_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS yigoutong_room_assistant_mentions (
  message_id TEXT NOT NULL REFERENCES yigoutong_send_receipts(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL,
  assistant_id TEXT NOT NULL,
  reply_id TEXT,
  PRIMARY KEY (message_id, assistant_id),
  FOREIGN KEY (room_id, assistant_id) REFERENCES yigoutong_room_assistants(room_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS yigoutong_room_assistant_mentions_seat
  ON yigoutong_room_assistant_mentions(room_id, assistant_id);
