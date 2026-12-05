ALTER TABLE yigoutong_send_receipts ADD COLUMN recalled_at INTEGER;

CREATE TABLE yigoutong_recall_audience (
  message_id TEXT NOT NULL REFERENCES yigoutong_send_receipts(id) ON DELETE CASCADE,
  membership_id TEXT NOT NULL REFERENCES yigoutong_organization_members(membership_id) ON DELETE CASCADE,
  acknowledged INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (message_id, membership_id)
);
CREATE INDEX yigoutong_recall_inbox ON yigoutong_recall_audience(membership_id, acknowledged, message_id);

CREATE TRIGGER yigoutong_remember_recall_sender AFTER INSERT ON yigoutong_send_receipts
BEGIN
  INSERT INTO yigoutong_recall_audience (message_id, membership_id) VALUES (NEW.id, NEW.sender_membership_id);
END;

CREATE TRIGGER yigoutong_remember_recall_recipient AFTER INSERT ON yigoutong_deliveries
BEGIN
  INSERT OR IGNORE INTO yigoutong_recall_audience (message_id, membership_id) VALUES (NEW.message_id, NEW.membership_id);
END;
