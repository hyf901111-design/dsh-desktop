CREATE TABLE account_activity (user_id TEXT PRIMARY KEY REFERENCES users(id), last_login_at INTEGER, last_seen_at INTEGER);
INSERT INTO account_activity(user_id,last_seen_at) SELECT user_id,MAX(started_at) FROM usage_events GROUP BY user_id;
INSERT INTO account_activity(user_id,last_login_at) SELECT user_id,MAX(expires_at)-2592000 FROM sessions GROUP BY user_id ON CONFLICT(user_id) DO UPDATE SET last_login_at=excluded.last_login_at;
CREATE TABLE account_login_events (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL);
CREATE INDEX account_login_user_time ON account_login_events(user_id,created_at);
CREATE TRIGGER admin_preserve_login AFTER DELETE ON sessions BEGIN
 INSERT INTO account_login_events(user_id,created_at) VALUES(OLD.user_id,OLD.expires_at-2592000);
 INSERT INTO account_activity(user_id,last_login_at) VALUES(OLD.user_id,OLD.expires_at-2592000) ON CONFLICT(user_id) DO UPDATE SET last_login_at=MAX(COALESCE(account_activity.last_login_at,0),excluded.last_login_at);
END;
CREATE TRIGGER admin_record_activity AFTER INSERT ON usage_events BEGIN
 INSERT INTO account_activity(user_id,last_seen_at) VALUES(NEW.user_id,NEW.started_at) ON CONFLICT(user_id) DO UPDATE SET last_seen_at=MAX(COALESCE(account_activity.last_seen_at,0),excluded.last_seen_at);
END;
CREATE TABLE admin_invite_metadata (invite_hash TEXT PRIMARY KEY REFERENCES invites(hash), label TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, created_by TEXT NOT NULL);
CREATE TABLE admin_audit (id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, target_id TEXT NOT NULL, target_label TEXT NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX admin_audit_time ON admin_audit(created_at);
