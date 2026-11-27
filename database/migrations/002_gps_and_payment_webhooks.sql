-- NOC Logistics Platform — Migration 002: GPS Accuracy/Battery Telemetry & Gateway Webhook Verification

ALTER TABLE driver_profiles ADD COLUMN IF NOT EXISTS last_gps_at TIMESTAMPTZ;

ALTER TABLE gps_tracking_logs ADD COLUMN IF NOT EXISTS accuracy_meters NUMERIC(8,2) DEFAULT 0;
ALTER TABLE gps_tracking_logs ADD COLUMN IF NOT EXISTS battery_pct INTEGER;
ALTER TABLE gps_tracking_logs ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'device_gps';
ALTER TABLE gps_tracking_logs ADD COLUMN IF NOT EXISTS is_offline_queued BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE payments ADD COLUMN IF NOT EXISTS checkout_url TEXT NOT NULL DEFAULT '';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS gateway_mode TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS gateway_raw_status TEXT NOT NULL DEFAULT '';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS webhook_verified_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('chapa', 'telebirr')),
  provider_tx_ref TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT '',
  signature_valid BOOLEAN NOT NULL DEFAULT FALSE,
  payload_json TEXT NOT NULL,
  processed_status TEXT NOT NULL DEFAULT 'received',
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_tx_ref ON payments(provider_tx_ref);
CREATE INDEX IF NOT EXISTS idx_driver_gps_updated ON driver_profiles(last_gps_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_tx_ref ON payment_webhook_events(provider_tx_ref, received_at DESC);
