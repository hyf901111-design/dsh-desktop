CREATE TABLE yigoutong_group_reminders (
  id TEXT PRIMARY KEY,
  owner_membership_id TEXT NOT NULL,
  room_id TEXT NOT NULL,
  assistant_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  schedule TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('enabled', 'paused', 'completed', 'deleted')),
  next_run INTEGER,
  last_sent_at INTEGER,
  created_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (room_id, assistant_id) REFERENCES yigoutong_room_assistants(room_id, id) ON DELETE CASCADE,
  FOREIGN KEY (room_id, owner_membership_id) REFERENCES yigoutong_room_members(room_id, membership_id) ON DELETE CASCADE
);

CREATE INDEX yigoutong_group_reminders_due ON yigoutong_group_reminders(next_run) WHERE state='enabled';
CREATE INDEX yigoutong_group_reminders_owner ON yigoutong_group_reminders(owner_membership_id, created_at);

CREATE TRIGGER yigoutong_stop_recalled_group_reminder
AFTER UPDATE OF recalled_at ON yigoutong_send_receipts
WHEN NEW.recalled_at IS NOT NULL
BEGIN
  UPDATE yigoutong_group_reminders SET state='deleted', next_run=NULL, revision=revision+1 WHERE id=NEW.id AND state<>'deleted';
END;
