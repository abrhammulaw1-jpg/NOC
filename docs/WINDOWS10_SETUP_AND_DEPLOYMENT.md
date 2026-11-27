# NOC Logistics Platform — Windows 10 Setup, Cloud PostgreSQL, Payments & Android GPS Testing Guide

This beginner-friendly guide walks step by step through running the unified **NOC Logistics Platform** (Shared Node.js/TypeScript Backend + Public Website + Admin Dashboard + Android App) on **Windows 10** with a **Cloud PostgreSQL Database**, **Chapa & Telebirr Sandbox Payments**, and **Real Android GPS Tracking** on a physical phone.

---

## 1. Prerequisites on Windows 10

Install these free tools on your Windows 10 PC:
1. **Node.js 22 LTS** (`https://nodejs.org`) — Check in PowerShell:
   ```powershell
   node -v
   npm -v
   ```
2. **PostgreSQL Client Tools** (optional for `pg_dump`/`psql` backups, `https://www.postgresql.org/download/windows/`).
3. **Android Studio (Ladybug or newer)** (`https://developer.android.com/studio`) with **Android SDK 35**, **Android Platform-Tools (`adb`)**, and **Google Play Services**.

Open **PowerShell** inside your extracted NOC project folder and install npm packages:
```powershell
npm install
```

---

## 2. Cloud PostgreSQL Database Setup & Non-Destructive Migration

NOC connects **Android**, **Public Website**, and **Admin Dashboard** to one central PostgreSQL database using connection pooling (`pg.Pool`).

### Step A — Create a Free Cloud PostgreSQL Database
Choose any managed PostgreSQL provider (for example **Neon**, **Supabase**, **Railway**, or **Google Cloud SQL**):
1. Create a PostgreSQL 15+ project/database (e.g., database name `noc_logistics`).
2. Copy the **Connection String** (`postgresql://user:password@host:5432/noc_logistics?sslmode=require`).

### Step B — Configure `.env` on Windows 10
Copy `.env.example` to `.env` in the project root:
```powershell
Copy-Item .env.example .env
notepad .env
```
Fill in:
```env
APP_URL=https://your-public-domain-or-ngrok-url
DATABASE_URL=postgresql://user:password@your-cloud-postgres-host:5432/noc_logistics?sslmode=require
PGSSL=require
PG_POOL_MAX=15

JWT_SECRET=replace-with-a-long-random-secret-at-least-32-chars
JWT_REFRESH_SECRET=replace-with-a-second-long-random-secret-at-least-32-chars
NOC_ADMIN_PASSCODE=choose-a-strong-admin-passcode
```

### Step C — Run PostgreSQL Schema Migrations
Run the SQL migration runner (creates all 17 tables, relationships, indexes, and records applied versions in `schema_migrations`):
```powershell
npm run db:migrate
```
Expected migrations applied:
- `database/migrations/001_initial_schema.sql`
- `database/migrations/002_gps_and_payment_webhooks.sql`

### Step D — Migrate Existing Local SQLite Data Without Deleting Anything
If you already used the local SQLite preview database (`./data/noc.db`) and want to move existing users, cargo, bids, vehicles, orders, GPS logs, payments, and audit history to Cloud PostgreSQL **without deleting or overwriting existing records**:
```powershell
npm run db:migrate-data
```
This script wraps the transfer in a PostgreSQL transaction using `ON CONFLICT DO NOTHING` so existing rows remain completely safe.

### Step E — Start the Unified Backend + Website + Admin Server
```powershell
npm run dev
```
Open your browser to `http://localhost:3000`. Verify `GET http://localhost:3000/api/v1/health` reports `"dbEngine": "postgres"`.

### Step F — Database Backup & Recovery Commands (Windows 10)
- **In-App Admin Snapshot**: Sign in to the Admin Dashboard → Overview/Backups tab → click **Create Snapshot**.
- **Full Cloud PostgreSQL Backup (`pg_dump`)**:
  ```powershell
  pg_dump "%DATABASE_URL%" -Fc -f "noc-backup-%DATE:~10,4%-%DATE:~4,2%-%DATE:~7,2%.dump"
  ```
- **Restore Backup (`pg_restore`)**:
  ```powershell
  pg_restore --clean --if-exists --no-owner -d "%DATABASE_URL%" noc-backup-2026-11-27.dump
  ```

---

## 3. Chapa & Telebirr Sandbox Integration

NOC never stores payment API secrets in Android or frontend code. Configure them **only** in your server `.env` file.

### Chapa Sandbox (ETB)
1. Create a merchant account on `https://dashboard.chapa.co` and switch to **Test Mode**.
2. Copy your **Test Secret Key** (`CHASECK_TEST-...`) and configure a **Webhook Secret** pointing to:
   `https://<your-public-url>/api/v1/payments/webhooks/chapa`
3. Add to `.env`:
   ```env
   CHAPA_SECRET_KEY=CHASECK_TEST-your-sandbox-key
   CHAPA_WEBHOOK_SECRET=your-webhook-secret
   ```
4. Restart the server (`npm run dev`). Shippers can now click **Pay with Chapa**, complete test checkout, click **Verify Status**, and Admins can release driver payout after delivery confirmation.

### Telebirr Merchant Sandbox (ETB)
1. Register on the Ethio Telecom Telebirr Developer Portal and obtain sandbox `APP_ID`, `APP_KEY`, `SHORT_CODE`, merchant RSA `PRIVATE_KEY`, and Telebirr `PUBLIC_KEY`.
2. Add them to `.env`:
   ```env
   TELEBIRR_BASE_URL=https://developerportal.ethiotelebirr.et:38443/apiaccess/payment/gateway
   TELEBIRR_APP_ID=your-app-id
   TELEBIRR_APP_KEY=your-app-key
   TELEBIRR_SHORT_CODE=your-short-code
   TELEBIRR_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
   TELEBIRR_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----"
   ```
3. Note: If Chapa or Telebirr credentials are omitted, NOC safely returns HTTP `503 GATEWAY_NOT_CONFIGURED` instead of faking a paid status, while **Bank Transfer** remains available with manual Admin escrow verification.

---

## 4. Testing Android App & Real GPS Tracking on a Physical Android Device (Windows 10)

### Step A — Expose Your Local Backend to Your Phone
A physical Android phone connected over USB/Wi-Fi needs your Windows 10 PC's LAN IP (or an HTTPS tunnel like `ngrok http 3000`):
1. Find your PC LAN IP in PowerShell:
   ```powershell
   ipconfig
   ```
   Look for **IPv4 Address** (e.g., `192.168.1.45`).
2. Allow Node.js through **Windows Defender Firewall** on Private Networks (port `3000`), OR use `adb reverse` over USB:
   ```powershell
   adb reverse tcp:3000 tcp:3000
   ```
   *(If you use `adb reverse tcp:3000 tcp:3000`, the phone can reach `http://127.0.0.1:3000/api/v1/` directly over the USB cable!)*

### Step B — Open `/android` in Android Studio
1. Open **Android Studio** → **File → Open** → select the `android/` folder inside this project.
2. In `android/app/build.gradle.kts`, verify `NOC_API_BASE_URL`:
   - Physical phone using `adb reverse tcp:3000 tcp:3000`: `"http://127.0.0.1:3000/api/v1/"`
   - Physical phone over Wi-Fi LAN: `"http://192.168.1.45:3000/api/v1/"` (replace with your PC IP)
   - Android Studio Emulator: `"http://10.0.2.2:3000/api/v1/"`
3. Wait for Gradle Sync to finish, and run Android unit tests from the `android/` folder:
   ```powershell
   cd android
   .\gradlew.bat testDebugUnitTest
   ```

### Step C — Enable USB Debugging & Install on Physical Phone
1. On your Android phone: **Settings → About Phone → tap Build Number 7 times** to unlock **Developer Options**.
2. Go to **Settings → Developer Options → enable USB Debugging**.
3. Enable **Location** in Quick Settings on the phone.
4. Connect phone via USB → accept **Allow USB Debugging** prompt → click **Run ▶** in Android Studio.

### Step D — Step-by-Step Real-Device GPS & Full End-to-End Test
1. **Website (Shipper)**: Register/login as a Shipper at `http://localhost:3000`, post cargo (e.g. Addis Ababa → Adama).
2. **Android App (Driver)**: Login as Driver on your phone, confirm the cargo appears automatically, tap **Accept** (or submit Bid & accept on Website), then tap **Confirm Pickup**.
3. **Grant GPS Permissions**: Tap **Send Live GPS Ping** or **Start Background GPS** → grant **Precise Location** (and **Allow all the time** for background updates while screen is off).
4. **Verify Live Coordinates**:
   - Step outside briefly or walk/drive so `FusedLocationProviderClient` updates real satellite coordinates.
   - Check the **Driver Route Map Canvas** on the phone showing your live pin + breadcrumb trail.
   - Open the **Shipper Workspace → Track Live GPS** on the Website and the **Admin Dashboard → Live Driver GPS Coordinates** map to see the exact same `lat`/`lng`, speed, accuracy (meters), and battery % update in PostgreSQL.
5. **Test Offline Queue & Recovery**:
   - Turn on **Airplane Mode** on the phone for 30 seconds while **Background GPS** is running — pings queue safely in `SharedPreferences` (`Offline Queued Pings` counter increments).
   - Turn off **Airplane Mode** — tap **Sync Offline Pings** (or wait for next interval) to verify `/api/v1/tracking/ping/batch` uploads all missed breadcrumbs chronologically.
6. **Complete Workflow**: Confirm delivery with receiver name on Android/Website → verify payment on Admin Dashboard → click **Release Payout** in Admin Escrow tab and inspect the Audit Logs & Transaction Ledger.
