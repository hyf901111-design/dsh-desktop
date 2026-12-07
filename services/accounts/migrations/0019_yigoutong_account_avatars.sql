CREATE TABLE IF NOT EXISTS yigoutong_account_avatars (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision TEXT,
  png BLOB,
  CHECK ((revision IS NULL AND png IS NULL) OR
    (revision IS NOT NULL AND length(revision) = 64 AND png IS NOT NULL AND length(png) BETWEEN 45 AND 524288))
);
