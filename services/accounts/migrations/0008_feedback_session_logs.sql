CREATE TABLE IF NOT EXISTS research_feedback_session_logs (
  notification_id TEXT PRIMARY KEY REFERENCES research_notifications(id) ON DELETE CASCADE,
  log TEXT NOT NULL
);
