CREATE TABLE tracker_public_owner (
  slot INTEGER PRIMARY KEY CHECK (slot = 1),
  owner_id TEXT NOT NULL
);
