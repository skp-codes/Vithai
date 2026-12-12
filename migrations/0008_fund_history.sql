-- Month-end fund figures (returns, risk, age) worked out from NAV history by scripts/refresh.mjs,
-- so past months' fund rankings can be rebuilt for Rank history. Shared by everyone, like schemes.
-- data = { asOf, funds: { <schemeCode>: { cagr3, cagr5, sharpe, ..., ageYears, navDate } } }
CREATE TABLE IF NOT EXISTS fund_history (
  month TEXT PRIMARY KEY,            -- YYYY-MM
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
