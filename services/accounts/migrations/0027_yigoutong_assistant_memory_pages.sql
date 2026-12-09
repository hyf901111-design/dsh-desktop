CREATE TABLE yigoutong_assistant_memory_uploads (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assistant_id TEXT NOT NULL,
  upload_id TEXT NOT NULL,
  base_revision INTEGER NOT NULL,
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  expires_at INTEGER,
  PRIMARY KEY (user_id, assistant_id, upload_id)
) WITHOUT ROWID;

CREATE INDEX yigoutong_assistant_memory_upload_expiry
ON yigoutong_assistant_memory_uploads(expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE yigoutong_assistant_memory_pages (
  user_id TEXT NOT NULL,
  assistant_id TEXT NOT NULL,
  upload_id TEXT NOT NULL,
  part INTEGER NOT NULL CHECK (part >= 0),
  records TEXT NOT NULL,
  PRIMARY KEY (user_id, assistant_id, upload_id, part),
  FOREIGN KEY (user_id, assistant_id, upload_id)
    REFERENCES yigoutong_assistant_memory_uploads(user_id, assistant_id, upload_id) ON DELETE CASCADE
) WITHOUT ROWID;

DROP TRIGGER yigoutong_assistant_sync_forget_memory;

CREATE TRIGGER yigoutong_assistant_sync_forget_memory AFTER UPDATE OF payload ON yigoutong_assistant_sync
WHEN NEW.kind = 'profile' AND NEW.payload IS NULL
BEGIN
  DELETE FROM yigoutong_assistant_sync
  WHERE user_id = NEW.user_id AND assistant_id = NEW.assistant_id AND kind = 'memory';
  DELETE FROM yigoutong_assistant_memory_uploads
  WHERE user_id = NEW.user_id AND assistant_id = NEW.assistant_id;
END;

CREATE TRIGGER yigoutong_assistant_memory_after_insert AFTER INSERT ON yigoutong_assistant_sync
WHEN NEW.kind = 'memory'
BEGIN
  UPDATE yigoutong_assistant_memory_uploads SET expires_at = NULL
  WHERE user_id = NEW.user_id AND assistant_id = NEW.assistant_id AND upload_id = json_extract(NEW.payload, '$.uploadId');
  DELETE FROM yigoutong_assistant_memory_uploads
  WHERE user_id = NEW.user_id AND assistant_id = NEW.assistant_id AND base_revision < NEW.revision
    AND upload_id IS NOT json_extract(NEW.payload, '$.uploadId');
END;

CREATE TRIGGER yigoutong_assistant_memory_after_update AFTER UPDATE OF revision ON yigoutong_assistant_sync
WHEN NEW.kind = 'memory'
BEGIN
  UPDATE yigoutong_assistant_memory_uploads SET expires_at = NULL
  WHERE user_id = NEW.user_id AND assistant_id = NEW.assistant_id AND upload_id = json_extract(NEW.payload, '$.uploadId');
  DELETE FROM yigoutong_assistant_memory_uploads
  WHERE user_id = NEW.user_id AND assistant_id = NEW.assistant_id AND base_revision < NEW.revision
    AND upload_id IS NOT json_extract(NEW.payload, '$.uploadId');
END;
