-- Chartink signals: stocks sent by Chartink scan alerts, what was bought, and when to sell.
CREATE TABLE IF NOT EXISTS signals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scan TEXT NOT NULL,                    -- Chartink scan name
  symbol TEXT NOT NULL,                  -- NSE symbol
  signal_date TEXT NOT NULL,             -- YYYY-MM-DD, Indian date
  signal_price REAL,
  status TEXT NOT NULL DEFAULT 'new',    -- new | bought | skipped | sold | covered (on scan A, but already on scan B that day)
  buy_date TEXT, buy_price REAL, qty REAL,
  charge REAL NOT NULL DEFAULT 0,        -- rupees per trade, fixed when the purchase is recorded
  sell_due TEXT,                         -- first weekday more than a year after buy_date
  sell_alerted TEXT,                     -- last date a sell alert was sent
  sell_date TEXT, sell_price REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, scan, symbol, signal_date)
);
CREATE INDEX IF NOT EXISTS idx_signals_user ON signals(user_id, status);
CREATE INDEX IF NOT EXISTS idx_signals_due ON signals(status, sell_due);

CREATE TABLE IF NOT EXISTS signal_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,            -- secret part of the web address Chartink posts to
  amount REAL NOT NULL DEFAULT 3000,
  charge REAL NOT NULL DEFAULT 35,
  email_on INTEGER NOT NULL DEFAULT 1,
  last_received TEXT
);

-- What the phone notifications say. Kept for a week.
CREATE TABLE IF NOT EXISTS signal_alerts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_signal_alerts ON signal_alerts(user_id, at);

CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Keys the server makes for itself (never sent to browsers, never in backups)
CREATE TABLE IF NOT EXISTS app_keys (key TEXT PRIMARY KEY, value TEXT NOT NULL);
