/* Accept 20% and 30% rewards. Preserve legacy draws, pending taps and
   all quota accounting keys so claim retries still return the original receipt. */
CREATE TABLE cyclops_runs_next (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at INTEGER NOT NULL,
  seed INTEGER NOT NULL,
  hard INTEGER NOT NULL CHECK(hard IN (0,1)),
  won_at INTEGER,
  taps INTEGER NOT NULL DEFAULT 0 CHECK(taps BETWEEN 0 AND 3),
  opened_at INTEGER,
  percent INTEGER CHECK(percent IN (0,1,3,5,10,20,30,100)),
  units INTEGER NOT NULL DEFAULT 0 CHECK(units >= 0),
  five_hour_at INTEGER,
  generation INTEGER,
  CHECK((taps < 3 AND opened_at IS NULL AND percent IS NULL AND units=0) OR
    (taps=3 AND won_at IS NOT NULL AND opened_at IS NOT NULL AND percent IS NOT NULL))
) STRICT;
INSERT INTO cyclops_runs_next
  (id,user_id,started_at,seed,hard,won_at,taps,opened_at,percent,units,five_hour_at,generation)
  SELECT id,user_id,started_at,seed,hard,won_at,taps,opened_at,percent,units,five_hour_at,generation
  FROM cyclops_runs;
DROP TABLE cyclops_runs;
ALTER TABLE cyclops_runs_next RENAME TO cyclops_runs;
CREATE INDEX cyclops_recent ON cyclops_runs(user_id,won_at DESC);
CREATE INDEX cyclops_five_hour ON cyclops_runs(five_hour_at,user_id) WHERE units>0;
