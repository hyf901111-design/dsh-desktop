ALTER TABLE ework_group_knowledge_tasks ADD COLUMN kind TEXT NOT NULL DEFAULT 'knowledge'
  CHECK (kind IN ('knowledge', 'request', 'contribution', 'synthesis'));

ALTER TABLE yigoutong_send_receipts ADD COLUMN group_continuation TEXT;
ALTER TABLE ework_group_knowledge_tasks ADD COLUMN assignments TEXT;
ALTER TABLE yigoutong_send_receipts ADD COLUMN group_local_synthesis INTEGER NOT NULL DEFAULT 0;
