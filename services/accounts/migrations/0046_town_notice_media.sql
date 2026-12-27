-- Old notices stay text-only. File bytes are private objects, never part of
-- the history list. The playlist changes in the same write as the revision.
ALTER TABLE digital_office_notices ADD COLUMN media TEXT
  CHECK (media IS NULL OR (length(media) <= 4096 AND json_valid(media)));
