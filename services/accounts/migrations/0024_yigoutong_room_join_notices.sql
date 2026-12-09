CREATE TABLE yigoutong_room_join_notices (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES yigoutong_rooms(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  people TEXT NOT NULL,
  audience TEXT NOT NULL
);

CREATE INDEX yigoutong_room_join_notices_room ON yigoutong_room_join_notices(room_id, created_at, id);
CREATE INDEX yigoutong_room_join_notices_expiry ON yigoutong_room_join_notices(created_at);
