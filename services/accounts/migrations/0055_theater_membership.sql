-- Bind a theater visit to a membership, never just to a user or an organization
-- name. Revoking and re-adding a user cannot restore their previous visit.
-- 2.1.1 supplies its choice only at the authenticated WebSocket handshake.
-- A legacy reconnect must never supersede an explicit directory selection.
ALTER TABLE digital_office_presence ADD COLUMN theater_member TEXT;
ALTER TABLE digital_office_presence ADD COLUMN theater_legacy_member TEXT;
