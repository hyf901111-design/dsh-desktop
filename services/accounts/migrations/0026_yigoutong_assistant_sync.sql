CREATE TABLE yigoutong_assistant_sync (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assistant_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('profile', 'memory')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  payload TEXT,
  CHECK (payload IS NOT NULL OR (kind = 'profile' AND assistant_id <> 'athena:personal')),
  PRIMARY KEY (user_id, kind, assistant_id)
) WITHOUT ROWID;

CREATE TRIGGER yigoutong_assistant_sync_forget_memory AFTER UPDATE OF payload ON yigoutong_assistant_sync
WHEN NEW.kind = 'profile' AND NEW.payload IS NULL
BEGIN
  DELETE FROM yigoutong_assistant_sync
  WHERE user_id = NEW.user_id AND assistant_id = NEW.assistant_id AND kind = 'memory';
END;
