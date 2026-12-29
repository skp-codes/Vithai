-- Chartink signals: also receive the alerts sent to another household member's webhook address
-- (JSON array of their user ids). Each person keeps their own list, amounts and purchases.
ALTER TABLE signal_settings ADD COLUMN follows TEXT NOT NULL DEFAULT '[]';
