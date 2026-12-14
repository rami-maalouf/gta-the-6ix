-- one launch email per selected city, using the driver's verified account address.
CREATE TABLE multiplayer_notifications (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  city TEXT NOT NULL CHECK (city IN ('new-york', 'san-francisco', 'dubai', 'beirut', 'calgary')),
  consented_at INTEGER NOT NULL DEFAULT (unixepoch()),
  consent_version INTEGER NOT NULL CHECK (consent_version > 0),
  PRIMARY KEY (player_id, city)
) WITHOUT ROWID;
CREATE INDEX multiplayer_notifications_by_city ON multiplayer_notifications(city, consented_at);
