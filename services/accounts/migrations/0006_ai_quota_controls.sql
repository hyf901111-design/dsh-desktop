ALTER TABLE ai_quota_pool ADD COLUMN settings_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_quota_pool ADD COLUMN reset_revision INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER ai_quota_pool_settings_guard
BEFORE UPDATE OF settings_version ON ai_quota_pool
WHEN NEW.settings_version <> OLD.settings_version + 1
BEGIN
  SELECT RAISE(ABORT, 'AI_QUOTA_SETTINGS_STALE');
END;

CREATE INDEX ai_quota_last_usage ON ai_quota_requests(user_id, admitted_at) WHERE billed_units > 0;
