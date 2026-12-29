-- Chartink signals: an amount per signal for each scan (scan key -> rupees). Scans not listed use signal_settings.amount.
ALTER TABLE signal_settings ADD COLUMN amounts TEXT NOT NULL DEFAULT '{}';
