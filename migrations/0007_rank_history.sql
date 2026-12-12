-- Monthly snapshot of each screener's top 10, per person, so rankings can be compared month to month.
-- scope = fund:<slot> | stock:in | stock:us
-- data = { filterId, filterName, dataAsOf, backfilled, pick, rows: [{ id, name, ticker, key, score }] }
CREATE TABLE IF NOT EXISTS rank_history (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month TEXT NOT NULL,               -- YYYY-MM
  scope TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, month, scope)
);
