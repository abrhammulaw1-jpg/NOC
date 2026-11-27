# NOC Logistics Platform — Shared REST & WebSocket API Specification

All three client platforms (**Android App**, **Public Website**, and **Admin Dashboard**) connect to **one shared backend** (`/api/v1/*` + `/ws`) backed by **one relational database** (`/database/schema.sql`, `/database/migrations/`).

- **Database Engine**: PostgreSQL (`DATABASE_URL` or `PGHOST`/`PGUSER`/`PGDATABASE` in production/staging) with SQLite (`./data/noc.db`) fallback only when PostgreSQL env vars are unset in preview.
- **Base URL**: `/api/v1` (HTTP/HTTPS on port 3000)
- **WebSocket URL**: `/ws?token=<accessToken>`
- **Currency**: `ETB` (Ethiopian Birr)
- **Languages**: `en` (English), `am` (Amharic / አማርኛ)
- **Auth**: `Authorization: Bearer <accessToken>` (15-min HS256 JWT + 14-day rotated Refresh Token)

---

## 1. System & Authentication (`/api/v1/health`, `/api/v1/auth`)

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Health check returning `dbEngine` (`postgres` \| `sqlite`), `gateways` readiness, cargo & order counts |
| `POST` | `/auth/register` | Public | Register `shipper` or `driver` account with profile & vehicle |
| `POST` | `/auth/login` | Public | Authenticate shipper/driver, returns `accessToken`, `refreshToken`, `user` |
| `POST` | `/auth/refresh` | Public | Rotate refresh token and issue fresh `accessToken` |
| `POST` | `/auth/logout` | Auth | Revoke refresh token(s) |
| `GET` | `/auth/me` | Auth | Return authenticated user profile bundle |
| `PATCH` | `/auth/language` | Auth | Persist preferred language (`en` or `am`) |
| `GET` | `/auth/admin/status` | Public | Check whether `NOC_ADMIN_PASSCODE` or claimed admin exists |
| `POST` | `/auth/admin/claim` | Public (One-time) | Claim initial admin account when unclaimed and env secret unset |
| `POST` | `/auth/admin/login` | Public | Authenticate admin via env passcode or claimed scrypt password |

## 2. Ethiopian Locations, Cargo Marketplace & Bids (`/api/v1/hubs`, `/api/v1/cargo`, `/api/v1/bids`)

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/hubs` | Public | All 14 Ethiopian Regions & Chartered Cities and 86 cities with GPS coordinates |
| `GET` | `/cargo` | Public | Search/filter cargo (`status`, `region`, `origin`, `destination`, `q`, `shipperId`) |
| `GET` | `/cargo/:id` | Public | Cargo detail, driver bids, and assigned transport order |
| `POST` | `/cargo` | Shipper / Admin | Create cargo request (`originRegion`, `originCity`, `destinationRegion`, `destinationCity`) |
| `POST` | `/cargo/:cargoId/accept` | Driver | Direct accept at shipper budget -> atomically creates Transport Order |
| `POST` | `/bids` | Driver | Submit or update bid with vehicle & proposed ETB rate |
| `POST` | `/bids/:bidId/accept` | Shipper / Admin | Accept bid -> atomically creates Transport Order & rejects competing bids |

## 3. Vehicles, Orders & Real GPS Tracking

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/vehicles/mine` | Driver | List authenticated driver's registered vehicles |
| `POST` | `/vehicles` | Driver | Register a commercial truck/vehicle |
| `GET` | `/orders` | Auth | List transport orders with `driver_current_lat`, `driver_current_lng`, `driver_last_gps_at` |
| `POST` | `/orders/:orderId/pickup` | Driver / Admin | Confirm cargo pickup and transition order to `in_transit` |
| `POST` | `/orders/:orderId/deliver` | Driver / Shipper / Admin | Record delivery confirmation + receiver signature; marks escrow `release_approved` |
| `POST` | `/tracking/ping` | Driver / Admin | Submit live GPS ping (`lat`, `lng`, `speedKmh`, `headingDeg`, `accuracyMeters`, `batteryPct`, `source`, `isOfflineQueued`, `recordedAt`) |
| `POST` | `/tracking/ping/batch` | Driver / Admin | Flush up to 200 offline-queued GPS coordinates chronologically after network recovery (`{ syncedCount }`) |
| `GET` | `/tracking/order/:orderId` | Auth | Retrieve ordered GPS breadcrumb trail for authorized shipper, assigned driver, or admin |
| `GET` | `/tracking/code/:trackingCode` | Public | Public shipment tracking by NOC tracking code (e.g. `NOC-ET-8421`), omits private `delivery_otp` |

## 4. Ethiopian Payments (Chapa, Telebirr, Bank Transfer in ETB), Notifications & Admin

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/payments/config` | Public | Gateway readiness status (`chapaConfigured`, `chapaMode`, `telebirrConfigured`, `bankTransferAvailable`) |
| `GET` | `/payments` | Auth | List escrow payments, `gatewayConfig`, and ETB transaction ledger |
| `POST` | `/payments/initiate` | Shipper / Admin | Initiate `chapa` Checkout, `telebirr` H5 Pre-Order, or `bank_transfer`. Returns `503 GATEWAY_NOT_CONFIGURED` if Chapa/Telebirr env secrets are unset |
| `POST` | `/payments/:paymentId/verify-gateway` | Shipper / Driver / Admin | Query Chapa Verify v1 or Telebirr QueryOrder API server-side and transition to `escrow_held` when paid |
| `POST` | `/payments/webhooks/chapa` | Public (HMAC-SHA256) | Official Chapa webhook verified via `x-chapa-signature` + server verify API, logged in `payment_webhook_events` |
| `POST` | `/payments/webhooks/telebirr` | Public (RSA-SHA256) | Official Telebirr notify callback verified via `TELEBIRR_PUBLIC_KEY`, logged in `payment_webhook_events` |
| `POST` | `/payments/:paymentId/verify` | Admin | Manually verify bank transfer slip or escrow deposit into `escrow_held` |
| `POST` | `/payments/:paymentId/release` | Admin | Approve & release 95% driver payout (5% platform fee) after order delivery confirmation |
| `GET` | `/notifications` | Auth | Bilingual EN/AM notifications & unread count |
| `POST` | `/notifications/:id/read` | Auth | Mark notification read |
| `POST` | `/notifications/read-all` | Auth | Mark all notifications read |
| `POST` | `/reviews` | Shipper / Driver | Submit 1–5 star post-delivery rating |
| `GET` | `/admin/overview` | Admin | Platform KPIs, `dbEngine`, `gatewayConfig`, `activeDriverLocations`, users, vehicles, audit logs, backups, corridor analytics |
| `PATCH` | `/admin/users/:userId` | Admin | Verify or suspend user/shipper/driver accounts |
| `PATCH` | `/admin/vehicles/:vehicleId` | Admin | Approve or reject commercial vehicle inspection |
| `POST` | `/admin/backups/snapshot` | Admin | Create verified PostgreSQL JSON snapshot or SQLite `VACUUM INTO` snapshot |
| `GET` | `/admin/reports/export` | Admin | Download CSV operational & ETB settlement report |

## 5. Real-Time WebSocket Events (`/ws`)

- `cargo:created` — New cargo posted from Android or Website
- `bid:created` — Driver submitted bid on cargo
- `bid:accepted` — Transport order assigned
- `order:updated` — Pickup or delivery confirmation recorded
- `gps:updated` — Live coordinate ping or offline batch update from driver device
- `payment:updated` — Chapa / Telebirr / Bank Transfer payment status change
- `notification:new` — Targeted bilingual notification for Shipper, Driver, or Admin
