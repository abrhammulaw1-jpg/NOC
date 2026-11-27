-- NOC Logistics Platform — Canonical PostgreSQL Cloud Schema
-- Shared across Android App, Public Website, and Admin Dashboard via One Backend API
-- Matches migrations/001_initial_schema.sql + migrations/002_gps_and_payment_webhooks.sql

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Users & Authentication
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  password_hash TEXT,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('shipper', 'driver', 'admin')),
  preferred_lang TEXT NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'am')),
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Refresh Tokens (JWT Rotation)
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Shipper Profiles
CREATE TABLE IF NOT EXISTS shipper_profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL,
  business_license_no TEXT NOT NULL,
  tin_number TEXT NOT NULL,
  city TEXT NOT NULL,
  region TEXT NOT NULL,
  address TEXT NOT NULL,
  verified_status TEXT NOT NULL DEFAULT 'pending' CHECK (verified_status IN ('pending', 'verified', 'rejected')),
  total_shipments INTEGER NOT NULL DEFAULT 0,
  rating_avg NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Driver Profiles
CREATE TABLE IF NOT EXISTS driver_profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  license_number TEXT NOT NULL,
  license_expiry TEXT NOT NULL,
  national_id TEXT NOT NULL,
  city TEXT NOT NULL,
  region TEXT NOT NULL,
  availability_status TEXT NOT NULL DEFAULT 'available' CHECK (availability_status IN ('available', 'on_trip', 'offline')),
  verified_status TEXT NOT NULL DEFAULT 'pending' CHECK (verified_status IN ('pending', 'verified', 'rejected')),
  current_lat DOUBLE PRECISION,
  current_lng DOUBLE PRECISION,
  last_gps_at TIMESTAMPTZ,
  total_trips INTEGER NOT NULL DEFAULT 0,
  rating_avg NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Vehicles
CREATE TABLE IF NOT EXISTS vehicles (
  id TEXT PRIMARY KEY,
  driver_id TEXT NOT NULL REFERENCES driver_profiles(id) ON DELETE CASCADE,
  plate_number TEXT NOT NULL UNIQUE,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('dry_van', 'flatbed', 'refrigerated', 'tanker', 'container_chassis', 'pickup')),
  make_model TEXT NOT NULL,
  year INTEGER NOT NULL,
  capacity_tons NUMERIC(8,2) NOT NULL,
  volume_m3 NUMERIC(8,2) NOT NULL DEFAULT 30.00,
  insurance_expiry TEXT NOT NULL,
  inspection_status TEXT NOT NULL DEFAULT 'pending' CHECK (inspection_status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Cargo Requests
CREATE TABLE IF NOT EXISTS cargo_requests (
  id TEXT PRIMARY KEY,
  shipper_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  cargo_type TEXT NOT NULL,
  weight_tons NUMERIC(8,2) NOT NULL,
  volume_m3 NUMERIC(8,2) NOT NULL DEFAULT 0,
  origin_city TEXT NOT NULL,
  origin_region TEXT NOT NULL,
  origin_lat DOUBLE PRECISION NOT NULL,
  origin_lng DOUBLE PRECISION NOT NULL,
  destination_city TEXT NOT NULL,
  destination_region TEXT NOT NULL,
  destination_lat DOUBLE PRECISION NOT NULL,
  destination_lng DOUBLE PRECISION NOT NULL,
  distance_km NUMERIC(8,2) NOT NULL DEFAULT 0,
  pickup_date TEXT NOT NULL,
  delivery_deadline TEXT NOT NULL,
  budget_etb NUMERIC(14,2) NOT NULL,
  description TEXT NOT NULL,
  special_requirements TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'bidding', 'assigned', 'in_transit', 'delivered', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Driver Bids
CREATE TABLE IF NOT EXISTS driver_bids (
  id TEXT PRIMARY KEY,
  cargo_id TEXT NOT NULL REFERENCES cargo_requests(id) ON DELETE CASCADE,
  driver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  proposed_price_etb NUMERIC(14,2) NOT NULL,
  estimated_hours INTEGER NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cargo_id, driver_id)
);

-- 8. Transport Orders
CREATE TABLE IF NOT EXISTS transport_orders (
  id TEXT PRIMARY KEY,
  cargo_id TEXT NOT NULL UNIQUE REFERENCES cargo_requests(id) ON DELETE CASCADE,
  shipper_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  driver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
  bid_id TEXT NOT NULL REFERENCES driver_bids(id) ON DELETE RESTRICT,
  agreed_price_etb NUMERIC(14,2) NOT NULL,
  tracking_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'pickup_confirmed', 'in_transit', 'arrived', 'delivered', 'completed', 'disputed', 'cancelled')),
  pickup_confirmed_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  delivery_otp TEXT NOT NULL,
  delivery_notes TEXT NOT NULL DEFAULT '',
  proof_receiver_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. GPS Tracking Logs
CREATE TABLE IF NOT EXISTS gps_tracking_logs (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES transport_orders(id) ON DELETE CASCADE,
  driver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  speed_kmh NUMERIC(6,2) NOT NULL DEFAULT 0,
  heading_deg NUMERIC(6,2) NOT NULL DEFAULT 0,
  location_label TEXT NOT NULL DEFAULT '',
  accuracy_meters NUMERIC(8,2) DEFAULT 0,
  battery_pct INTEGER,
  source TEXT NOT NULL DEFAULT 'device_gps',
  is_offline_queued BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Payments (Ethiopian Gateways: Chapa, Telebirr, Bank Transfer in ETB)
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES transport_orders(id) ON DELETE CASCADE,
  shipper_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  driver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_etb NUMERIC(14,2) NOT NULL,
  platform_fee_etb NUMERIC(14,2) NOT NULL,
  driver_payout_etb NUMERIC(14,2) NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('chapa', 'telebirr', 'bank_transfer')),
  provider_tx_ref TEXT NOT NULL,
  bank_account_ref TEXT NOT NULL DEFAULT '',
  checkout_url TEXT NOT NULL DEFAULT '',
  gateway_mode TEXT NOT NULL DEFAULT 'manual',
  gateway_raw_status TEXT NOT NULL DEFAULT '',
  webhook_verified_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'escrow_held', 'release_approved', 'released', 'refunded', 'failed')),
  verified_by_admin_id TEXT REFERENCES users(id),
  verified_at TIMESTAMPTZ,
  released_by_admin_id TEXT REFERENCES users(id),
  released_at TIMESTAMPTZ,
  receipt_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Payment Webhook Audit Events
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

-- 12. Transaction Ledger
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES transport_orders(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('escrow_deposit', 'platform_fee', 'driver_payout', 'refund')),
  amount_etb NUMERIC(14,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'ETB',
  reference_code TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Bilingual Notifications (English & Amharic)
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title_en TEXT NOT NULL,
  title_am TEXT NOT NULL,
  body_en TEXT NOT NULL,
  body_am TEXT NOT NULL,
  category TEXT NOT NULL,
  related_entity_type TEXT NOT NULL DEFAULT '',
  related_entity_id TEXT NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Reviews & Ratings
CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES transport_orders(id) ON DELETE CASCADE,
  reviewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id, reviewer_id)
);

-- 15. Security Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}',
  ip_address TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Database Backup Snapshots
CREATE TABLE IF NOT EXISTS backup_records (
  id TEXT PRIMARY KEY,
  created_by_admin_id TEXT NOT NULL REFERENCES users(id),
  file_name TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  row_counts_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_cargo_status ON cargo_requests(status);
CREATE INDEX IF NOT EXISTS idx_cargo_origin_dest ON cargo_requests(origin_city, destination_city);
CREATE INDEX IF NOT EXISTS idx_cargo_regions ON cargo_requests(origin_region, destination_region);
CREATE INDEX IF NOT EXISTS idx_bids_cargo ON driver_bids(cargo_id);
CREATE INDEX IF NOT EXISTS idx_orders_shipper_driver ON transport_orders(shipper_id, driver_id);
CREATE INDEX IF NOT EXISTS idx_gps_order_time ON gps_tracking_logs(order_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_driver_gps_updated ON driver_profiles(last_gps_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_tx_ref ON payments(provider_tx_ref);
CREATE INDEX IF NOT EXISTS idx_webhook_tx_ref ON payment_webhook_events(provider_tx_ref, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
