import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const { Pool, types } = pg;

// Ensure PostgreSQL NUMERIC (1700) and BIGINT/COUNT (20) return JavaScript numbers matching SQLite behavior
types.setTypeParser(1700, (val: string) => parseFloat(val));
types.setTypeParser(20, (val: string) => parseInt(val, 10));

export type DbEngine = 'postgres' | 'sqlite';

export interface DbClient {
  engine: DbEngine;
  queryAll<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number }>;
}

const DB_DIR = path.resolve(process.cwd(), 'data');
const SQLITE_PATH = process.env.DB_PATH
  ? path.resolve(process.cwd(), process.env.DB_PATH)
  : path.join(DB_DIR, 'noc.db');

function hasPostgresConfig(): boolean {
  return Boolean(
    (process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0) ||
      (process.env.PGHOST && process.env.PGUSER && process.env.PGDATABASE)
  );
}

export function getDbEngine(): DbEngine {
  return hasPostgresConfig() ? 'postgres' : 'sqlite';
}

export function getDbPath(): string {
  return SQLITE_PATH;
}

export function dbBool(val: boolean): boolean | number {
  return getDbEngine() === 'postgres' ? Boolean(val) : val ? 1 : 0;
}

export function isDbTrue(val: unknown): boolean {
  return val === true || val === 1 || val === '1' || val === 't' || val === 'true';
}

export function nowIso(): string {
  return new Date().toISOString();
}

// Convert `?` placeholders to `$1, $2, ...` safely (ignoring `?` inside single-quoted string literals)
export function toPostgresSql(sql: string): string {
  let out = '';
  let paramIdx = 0;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
      continue;
    }
    if (ch === '?' && !inSingleQuote) {
      paramIdx++;
      out += `$${paramIdx}`;
      continue;
    }
    out += ch;
  }
  return out.replace(/datetime\('now'\)/gi, 'NOW()');
}

declare global {
  var _nocPgPool: pg.Pool | undefined;
  var _nocSqliteDb: DatabaseSync | undefined;
}

export function getPgPool(): pg.Pool {
  if (!globalThis._nocPgPool) {
    const connStr = process.env.DATABASE_URL?.trim();
    const sslMode = process.env.PGSSL?.trim()?.toLowerCase();
    const useSsl =
      sslMode === 'true' ||
      sslMode === 'require' ||
      (connStr ? connStr.includes('sslmode=require') || !connStr.includes('localhost') : false);

    const poolConfig: pg.PoolConfig = connStr
      ? {
          connectionString: connStr,
          max: Number(process.env.PG_POOL_MAX || 15),
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 15000,
          ssl: useSsl
            ? { rejectUnauthorized: process.env.PG_SSL_REJECT_UNAUTHORIZED !== 'false' }
            : undefined,
        }
      : {
          host: process.env.PGHOST,
          port: Number(process.env.PGPORT || 5432),
          user: process.env.PGUSER,
          password: process.env.PGPASSWORD,
          database: process.env.PGDATABASE,
          max: Number(process.env.PG_POOL_MAX || 15),
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 15000,
          ssl: useSsl
            ? { rejectUnauthorized: process.env.PG_SSL_REJECT_UNAUTHORIZED !== 'false' }
            : undefined,
        };

    globalThis._nocPgPool = new Pool(poolConfig);
    globalThis._nocPgPool.on('error', (err) => {
      console.error('Unexpected PostgreSQL pool error:', err);
    });
  }
  return globalThis._nocPgPool;
}

export function getSqliteDb(): DatabaseSync {
  if (!globalThis._nocSqliteDb) {
    if (!fs.existsSync(path.dirname(SQLITE_PATH))) {
      fs.mkdirSync(path.dirname(SQLITE_PATH), { recursive: true });
    }
    const instance = new DatabaseSync(SQLITE_PATH);
    instance.exec('PRAGMA journal_mode = WAL;');
    instance.exec('PRAGMA foreign_keys = ON;');
    globalThis._nocSqliteDb = instance;
  }
  return globalThis._nocSqliteDb;
}

function normalizeSqlParams(params: unknown[]): unknown[] {
  return params.map((p) => (p === undefined ? null : p));
}

function sanitizeRow<T>(row: unknown): T {
  return row as T;
}

const rootClient: DbClient = {
  get engine() {
    return getDbEngine();
  },
  async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const cleanParams = normalizeSqlParams(params);
    if (getDbEngine() === 'postgres') {
      const res = await getPgPool().query(toPostgresSql(sql), cleanParams);
      return res.rows.map((r) => sanitizeRow<T>(r));
    }
    const stmt = getSqliteDb().prepare(sql);
    return stmt.all(...(cleanParams as Array<string | number | null>)) as T[];
  },
  async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const rows = await rootClient.queryAll<T>(sql, params);
    return rows[0];
  },
  async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
    const cleanParams = normalizeSqlParams(params);
    if (getDbEngine() === 'postgres') {
      const res = await getPgPool().query(toPostgresSql(sql), cleanParams);
      return { rowCount: res.rowCount ?? 0 };
    }
    const stmt = getSqliteDb().prepare(sql);
    const info = stmt.run(...(cleanParams as Array<string | number | null>));
    return { rowCount: Number(info.changes ?? 0) };
  },
};

export async function dbQueryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return rootClient.queryAll<T>(sql, params);
}

export async function dbQueryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  return rootClient.queryOne<T>(sql, params);
}

export async function dbExecute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
  return rootClient.execute(sql, params);
}

export async function dbTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
  if (getDbEngine() === 'postgres') {
    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const txClient: DbClient = {
        engine: 'postgres',
        async queryAll<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<R[]> {
          const res = await client.query(toPostgresSql(sql), normalizeSqlParams(params));
          return res.rows as R[];
        },
        async queryOne<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<R | undefined> {
          const res = await client.query(toPostgresSql(sql), normalizeSqlParams(params));
          return res.rows[0] as R | undefined;
        },
        async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
          const res = await client.query(toPostgresSql(sql), normalizeSqlParams(params));
          return { rowCount: res.rowCount ?? 0 };
        },
      };
      const result = await fn(txClient);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const sqlite = getSqliteDb();
  sqlite.exec('BEGIN');
  try {
    const result = await fn(rootClient);
    sqlite.exec('COMMIT');
    return result;
  } catch (err) {
    sqlite.exec('ROLLBACK');
    throw err;
  }
}

export async function runPostgresMigrations(): Promise<string[]> {
  const pool = getPgPool();
  const migrationsDir = path.resolve(process.cwd(), 'database', 'migrations');
  if (!fs.existsSync(migrationsDir)) return [];

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const client = await pool.connect();
  const appliedNow: string[] = [];
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    const existing = await client.query('SELECT version FROM schema_migrations');
    const appliedSet = new Set(existing.rows.map((r: { version: string }) => r.version));

    for (const file of files) {
      if (appliedSet.has(file)) continue;
      const sqlContent = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sqlContent);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING', [file]);
        await client.query('COMMIT');
        appliedNow.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    client.release();
  }
  return appliedNow;
}

function ensureSqliteSchema(): void {
  const sqlite = getSqliteDb();
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('shipper', 'driver', 'admin')),
      preferred_lang TEXT NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'am')),
      is_verified INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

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
      rating_avg REAL NOT NULL DEFAULT 5.0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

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
      current_lat REAL,
      current_lng REAL,
      last_gps_at TEXT,
      total_trips INTEGER NOT NULL DEFAULT 0,
      rating_avg REAL NOT NULL DEFAULT 5.0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      driver_id TEXT NOT NULL REFERENCES driver_profiles(id) ON DELETE CASCADE,
      plate_number TEXT NOT NULL UNIQUE,
      vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('dry_van', 'flatbed', 'refrigerated', 'tanker', 'container_chassis', 'pickup')),
      make_model TEXT NOT NULL,
      year INTEGER NOT NULL,
      capacity_tons REAL NOT NULL,
      volume_m3 REAL NOT NULL DEFAULT 30.0,
      insurance_expiry TEXT NOT NULL,
      inspection_status TEXT NOT NULL DEFAULT 'pending' CHECK (inspection_status IN ('pending', 'approved', 'rejected')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cargo_requests (
      id TEXT PRIMARY KEY,
      shipper_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      cargo_type TEXT NOT NULL,
      weight_tons REAL NOT NULL,
      volume_m3 REAL NOT NULL DEFAULT 0,
      origin_city TEXT NOT NULL,
      origin_region TEXT NOT NULL,
      origin_lat REAL NOT NULL,
      origin_lng REAL NOT NULL,
      destination_city TEXT NOT NULL,
      destination_region TEXT NOT NULL,
      destination_lat REAL NOT NULL,
      destination_lng REAL NOT NULL,
      distance_km REAL NOT NULL DEFAULT 0,
      pickup_date TEXT NOT NULL,
      delivery_deadline TEXT NOT NULL,
      budget_etb REAL NOT NULL,
      description TEXT NOT NULL,
      special_requirements TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'bidding', 'assigned', 'in_transit', 'delivered', 'completed', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS driver_bids (
      id TEXT PRIMARY KEY,
      cargo_id TEXT NOT NULL REFERENCES cargo_requests(id) ON DELETE CASCADE,
      driver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
      proposed_price_etb REAL NOT NULL,
      estimated_hours INTEGER NOT NULL,
      message TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'withdrawn')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (cargo_id, driver_id)
    );

    CREATE TABLE IF NOT EXISTS transport_orders (
      id TEXT PRIMARY KEY,
      cargo_id TEXT NOT NULL UNIQUE REFERENCES cargo_requests(id) ON DELETE CASCADE,
      shipper_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      driver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
      bid_id TEXT NOT NULL REFERENCES driver_bids(id) ON DELETE RESTRICT,
      agreed_price_etb REAL NOT NULL,
      tracking_code TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'pickup_confirmed', 'in_transit', 'arrived', 'delivered', 'completed', 'disputed', 'cancelled')),
      pickup_confirmed_at TEXT,
      delivered_at TEXT,
      delivery_otp TEXT NOT NULL,
      delivery_notes TEXT NOT NULL DEFAULT '',
      proof_receiver_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gps_tracking_logs (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES transport_orders(id) ON DELETE CASCADE,
      driver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      speed_kmh REAL NOT NULL DEFAULT 0,
      heading_deg REAL NOT NULL DEFAULT 0,
      location_label TEXT NOT NULL DEFAULT '',
      accuracy_meters REAL DEFAULT 0,
      battery_pct INTEGER,
      source TEXT NOT NULL DEFAULT 'device_gps',
      is_offline_queued INTEGER NOT NULL DEFAULT 0,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE REFERENCES transport_orders(id) ON DELETE CASCADE,
      shipper_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      driver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount_etb REAL NOT NULL,
      platform_fee_etb REAL NOT NULL,
      driver_payout_etb REAL NOT NULL,
      provider TEXT NOT NULL CHECK (provider IN ('chapa', 'telebirr', 'bank_transfer')),
      provider_tx_ref TEXT NOT NULL,
      bank_account_ref TEXT NOT NULL DEFAULT '',
      checkout_url TEXT NOT NULL DEFAULT '',
      gateway_mode TEXT NOT NULL DEFAULT 'manual',
      gateway_raw_status TEXT NOT NULL DEFAULT '',
      webhook_verified_at TEXT,
      status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'escrow_held', 'release_approved', 'released', 'refunded', 'failed')),
      verified_by_admin_id TEXT REFERENCES users(id),
      verified_at TEXT,
      released_by_admin_id TEXT REFERENCES users(id),
      released_at TEXT,
      receipt_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_webhook_events (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL CHECK (provider IN ('chapa', 'telebirr')),
      provider_tx_ref TEXT NOT NULL,
      event_type TEXT NOT NULL DEFAULT '',
      signature_valid INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL,
      processed_status TEXT NOT NULL DEFAULT 'received',
      received_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      payment_id TEXT NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
      order_id TEXT NOT NULL REFERENCES transport_orders(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      tx_type TEXT NOT NULL CHECK (tx_type IN ('escrow_deposit', 'platform_fee', 'driver_payout', 'refund')),
      amount_etb REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'ETB',
      reference_code TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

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
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES transport_orders(id) ON DELETE CASCADE,
      reviewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reviewee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (order_id, reviewer_id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS backup_records (
      id TEXT PRIMARY KEY,
      created_by_admin_id TEXT NOT NULL REFERENCES users(id),
      file_name TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      row_counts_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe incremental column additions for existing SQLite databases without losing any user data
  const alterStatements = [
    "ALTER TABLE driver_profiles ADD COLUMN last_gps_at TEXT",
    "ALTER TABLE gps_tracking_logs ADD COLUMN accuracy_meters REAL DEFAULT 0",
    "ALTER TABLE gps_tracking_logs ADD COLUMN battery_pct INTEGER",
    "ALTER TABLE gps_tracking_logs ADD COLUMN source TEXT NOT NULL DEFAULT 'device_gps'",
    "ALTER TABLE gps_tracking_logs ADD COLUMN is_offline_queued INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE payments ADD COLUMN checkout_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE payments ADD COLUMN gateway_mode TEXT NOT NULL DEFAULT 'manual'",
    "ALTER TABLE payments ADD COLUMN gateway_raw_status TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE payments ADD COLUMN webhook_verified_at TEXT",
  ];
  for (const stmt of alterStatements) {
    try {
      sqlite.exec(stmt);
    } catch {
      // Column already exists
    }
  }

  sqlite.exec(`
    CREATE INDEX IF NOT EXISTS idx_cargo_status ON cargo_requests(status);
    CREATE INDEX IF NOT EXISTS idx_cargo_regions ON cargo_requests(origin_region, destination_region);
    CREATE INDEX IF NOT EXISTS idx_bids_cargo ON driver_bids(cargo_id);
    CREATE INDEX IF NOT EXISTS idx_orders_shipper_driver ON transport_orders(shipper_id, driver_id);
    CREATE INDEX IF NOT EXISTS idx_gps_order_time ON gps_tracking_logs(order_id, recorded_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
    CREATE INDEX IF NOT EXISTS idx_payments_tx_ref ON payments(provider_tx_ref);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);
}

export async function initializeDatabase(): Promise<void> {
  if (getDbEngine() === 'postgres') {
    await runPostgresMigrations();
  } else {
    ensureSqliteSchema();
  }
  await seedMarketplaceCorridors();
}

export async function closeDatabase(): Promise<void> {
  if (globalThis._nocPgPool) {
    await globalThis._nocPgPool.end();
    globalThis._nocPgPool = undefined;
  }
  if (globalThis._nocSqliteDb) {
    globalThis._nocSqliteDb.close();
    globalThis._nocSqliteDb = undefined;
  }
}

async function seedMarketplaceCorridors(): Promise<void> {
  const existingCargo = await dbQueryOne<{ count: number }>('SELECT COUNT(*) AS count FROM cargo_requests');
  if ((existingCargo?.count ?? 0) > 0) {
    return;
  }

  const shipper1Id = 'shp-user-abyssinia';
  const shipper2Id = 'shp-user-riftvalley';
  const driver1Id = 'drv-user-dawit';
  const driver2Id = 'drv-user-kebede';
  const driver3Id = 'drv-user-bekele';

  await dbTransaction(async (tx) => {
    const usersData = [
      [shipper1Id, 'dispatch@abyssiniaagro.et', '+251911204411', 'Selamawit Tadesse', 'shipper', 'am'],
      [shipper2Id, 'supply@riftvalleycement.et', '+251911459902', 'Yohannes Girma', 'shipper', 'en'],
      [driver1Id, 'dawit.fleet@noc-carriers.et', '+251922318845', 'Dawit Mekonnen', 'driver', 'am'],
      [driver2Id, 'kebede.transport@noc-carriers.et', '+251913670021', 'Kebede Tesfaye', 'driver', 'en'],
      [driver3Id, 'bekele.coldchain@noc-carriers.et', '+251911882314', 'Bekele Alemu', 'driver', 'am'],
    ];

    for (const u of usersData) {
      await tx.execute(
        `INSERT INTO users (id, email, phone, password_hash, full_name, role, preferred_lang, is_verified, is_active)
         VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
        [...u, dbBool(true), dbBool(true)]
      );
    }

    await tx.execute(
      `INSERT INTO shipper_profiles (id, user_id, company_name, business_license_no, tin_number, city, region, address, verified_status, total_shipments, rating_avg)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?, ?) ON CONFLICT (id) DO NOTHING`,
      ['sp-1', shipper1Id, 'Abyssinia Highland Agro Export PLC', 'ETH-BL-884120', '0048192731', 'Addis Ababa', 'Addis Ababa', 'Bole Sub-City, Woreda 03', 38, 4.9]
    );
    await tx.execute(
      `INSERT INTO shipper_profiles (id, user_id, company_name, business_license_no, tin_number, city, region, address, verified_status, total_shipments, rating_avg)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?, ?) ON CONFLICT (id) DO NOTHING`,
      ['sp-2', shipper2Id, 'Rift Valley Industrial Supply S.C.', 'ETH-BL-552904', '0031904418', 'Adama', 'Oromia', 'Adama Industrial Corridor Km 4', 24, 4.8]
    );

    const now = nowIso();
    await tx.execute(
      `INSERT INTO driver_profiles (id, user_id, license_number, license_expiry, national_id, city, region, availability_status, verified_status, current_lat, current_lng, last_gps_at, total_trips, rating_avg)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      ['dp-1', driver1Id, 'ET-DL-440918', '2028-06-30', 'FAN-90128341', 'Modjo', 'Oromia', 'on_trip', 8.9833, 40.1667, now, 64, 4.95]
    );
    await tx.execute(
      `INSERT INTO driver_profiles (id, user_id, license_number, license_expiry, national_id, city, region, availability_status, verified_status, current_lat, current_lng, last_gps_at, total_trips, rating_avg)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      ['dp-2', driver2Id, 'ET-DL-771203', '2028-11-15', 'FAN-66201944', 'Addis Ababa', 'Addis Ababa', 'available', 9.0054, 38.7636, now, 41, 4.85]
    );
    await tx.execute(
      `INSERT INTO driver_profiles (id, user_id, license_number, license_expiry, national_id, city, region, availability_status, verified_status, current_lat, current_lng, last_gps_at, total_trips, rating_avg)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      ['dp-3', driver3Id, 'ET-DL-519082', '2029-02-20', 'FAN-78412093', 'Hawassa', 'Sidama', 'available', 7.0504, 38.4955, now, 53, 4.92]
    );

    await tx.execute(
      `INSERT INTO vehicles (id, driver_id, plate_number, vehicle_type, make_model, year, capacity_tons, volume_m3, insurance_expiry, inspection_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved') ON CONFLICT (id) DO NOTHING`,
      ['veh-1', 'dp-1', 'ET-3-84219-AA', 'container_chassis', 'Volvo FH16 6x4', 2022, 34.0, 68.0, '2027-09-01']
    );
    await tx.execute(
      `INSERT INTO vehicles (id, driver_id, plate_number, vehicle_type, make_model, year, capacity_tons, volume_m3, insurance_expiry, inspection_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved') ON CONFLICT (id) DO NOTHING`,
      ['veh-2', 'dp-2', 'ET-3-51904-OR', 'flatbed', 'Sinotruk HOWO A7', 2021, 28.0, 52.0, '2027-12-15']
    );
    await tx.execute(
      `INSERT INTO vehicles (id, driver_id, plate_number, vehicle_type, make_model, year, capacity_tons, volume_m3, insurance_expiry, inspection_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved') ON CONFLICT (id) DO NOTHING`,
      ['veh-3', 'dp-3', 'ET-3-90311-SD', 'refrigerated', 'Mercedes-Benz Actros 2645', 2023, 18.0, 44.0, '2028-03-10']
    );

    const cargoSeed = [
      [
        'crg-modjo-djibouti', shipper1Id,
        'Washed Yirgacheffe & Sidama Coffee — 40ft Export Container',
        'Agricultural Export', 26.5, 62.0,
        'Modjo', 'Oromia', 8.5867, 39.1211,
        'Dire Dawa', 'Dire Dawa', 9.6009, 41.8501,
        442, '2026-11-28', '2026-11-30', 148000,
        'Sealed 40ft dry container bound for Djibouti corridor transit clearance at Dire Dawa dry port.',
        'Customs seal integrity check required at Awash checkpoint', 'in_transit',
      ],
      [
        'crg-hawassa-addis', shipper1Id,
        'Fresh Avocado & Horticulture Cold-Chain Dispatch',
        'Perishable Cold Chain', 14.0, 38.0,
        'Hawassa', 'Sidama', 7.0504, 38.4955,
        'Addis Ababa', 'Addis Ababa', 9.0054, 38.7636,
        275, '2026-11-29', '2026-11-30', 76500,
        'Temperature-controlled +6°C export produce crates from Hawassa Agro-Industrial Park to Bole Cargo Terminal.',
        'Active reefer logging between +5°C and +7°C', 'bidding',
      ],
      [
        'crg-adama-bahirdar', shipper2Id,
        'Structural Steel Rebar & Industrial Conduit Bundle',
        'Construction Materials', 24.0, 28.0,
        'Adama', 'Oromia', 8.5400, 39.2700,
        'Bahir Dar', 'Amhara', 11.5742, 37.3614,
        648, '2026-12-01', '2026-12-04', 185000,
        'Bundled 12m structural rebar lots requiring heavy flatbed trailer with side chains and tarpaulin.',
        'Flatbed strapping kit and tarpaulin mandatory', 'open',
      ],
      [
        'crg-addis-mekelle', shipper2Id,
        'Solar Microgrid Inverters & Battery Racks',
        'Industrial Electronics', 11.5, 32.0,
        'Addis Ababa', 'Addis Ababa', 9.0054, 38.7636,
        'Mekelle', 'Tigray', 13.4967, 39.4753,
        783, '2026-12-02', '2026-12-06', 212000,
        'Palletized lithium battery banks and inverters for regional clinic electrification project.',
        'Shock-absorbing pallet locks and dry van weather seal', 'open',
      ],
      [
        'crg-jimma-addis', shipper1Id,
        'Grade-1 Unwashed Jimma Coffee Lots (320 Bags)',
        'Agricultural Export', 19.2, 42.0,
        'Jimma', 'Oromia', 7.6734, 36.8344,
        'Addis Ababa', 'Addis Ababa', 9.0054, 38.7636,
        352, '2026-11-20', '2026-11-22', 94000,
        'Jute-sacked coffee lots delivered to Kaliti ECX bonded warehouse.',
        'Moisture-protected tarpaulin cover', 'completed',
      ],
    ];

    for (const c of cargoSeed) {
      await tx.execute(
        `INSERT INTO cargo_requests (
          id, shipper_id, title, cargo_type, weight_tons, volume_m3,
          origin_city, origin_region, origin_lat, origin_lng,
          destination_city, destination_region, destination_lat, destination_lng,
          distance_km, pickup_date, delivery_deadline, budget_etb, description, special_requirements, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
        c
      );
    }

    const bidSeed = [
      ['bid-modjo-1', 'crg-modjo-djibouti', driver1Id, 'veh-1', 142000, 14, 'Ready at Modjo Dry Port gate with sealed chassis and Djibouti corridor clearance.', 'accepted'],
      ['bid-hawassa-1', 'crg-hawassa-addis', driver3Id, 'veh-3', 74000, 7, 'Actros reefer pre-cooled to +6°C, stationed 15km from Hawassa Industrial Park.', 'pending'],
      ['bid-adama-1', 'crg-adama-bahirdar', driver2Id, 'veh-2', 179000, 18, 'HOWO A7 28-ton flatbed with heavy lashing chains ready in Adama.', 'pending'],
      ['bid-jimma-1', 'crg-jimma-addis', driver2Id, 'veh-2', 92000, 11, 'Completed delivery to Kaliti ECX warehouse.', 'accepted'],
    ];

    for (const b of bidSeed) {
      await tx.execute(
        `INSERT INTO driver_bids (id, cargo_id, driver_id, vehicle_id, proposed_price_etb, estimated_hours, message, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
        b
      );
    }

    await tx.execute(
      `INSERT INTO transport_orders (
        id, cargo_id, shipper_id, driver_id, vehicle_id, bid_id,
        agreed_price_etb, tracking_code, status, pickup_confirmed_at, delivered_at,
        delivery_otp, delivery_notes, proof_receiver_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [
        'ord-modjo-001', 'crg-modjo-djibouti', shipper1Id, driver1Id, 'veh-1', 'bid-modjo-1',
        142000, 'NOC-ET-8421', 'in_transit', '2026-11-27T06:15:00.000Z', null,
        '4829', 'Departed Modjo terminal cleanly, passing Awash bridge checkpoint.', '',
      ]
    );
    await tx.execute(
      `INSERT INTO transport_orders (
        id, cargo_id, shipper_id, driver_id, vehicle_id, bid_id,
        agreed_price_etb, tracking_code, status, pickup_confirmed_at, delivered_at,
        delivery_otp, delivery_notes, proof_receiver_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [
        'ord-jimma-002', 'crg-jimma-addis', shipper1Id, driver2Id, 'veh-2', 'bid-jimma-1',
        92000, 'NOC-ET-7310', 'completed', '2026-11-20T07:00:00.000Z', '2026-11-21T16:40:00.000Z',
        '9104', 'All 320 jute bags unloaded and weighed at Kaliti ECX bay 4.', 'Solomon Bekele (ECX Receiving Officer)',
      ]
    );

    const gpsSeed = [
      [randomUUID(), 'ord-modjo-001', driver1Id, 8.5867, 39.1211, 0, 72, 'Modjo Dry Port Gate', '2026-11-27T06:15:00.000Z'],
      [randomUUID(), 'ord-modjo-001', driver1Id, 8.5400, 39.2700, 68, 68, 'Adama Toll Expressway Exit', '2026-11-27T07:10:00.000Z'],
      [randomUUID(), 'ord-modjo-001', driver1Id, 8.8312, 39.9145, 74, 59, 'Metehara Sugar Belt Corridor', '2026-11-27T08:45:00.000Z'],
      [randomUUID(), 'ord-modjo-001', driver1Id, 8.9833, 40.1667, 62, 64, 'Awash Arba Weighbridge', '2026-11-27T09:50:00.000Z'],
    ];

    for (const g of gpsSeed) {
      await tx.execute(
        `INSERT INTO gps_tracking_logs (id, order_id, driver_id, lat, lng, speed_kmh, heading_deg, location_label, accuracy_meters, source, is_offline_queued, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 12, 'device_gps', ?, ?) ON CONFLICT (id) DO NOTHING`,
        [g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7], dbBool(false), g[8]]
      );
    }

    await tx.execute(
      `INSERT INTO payments (
        id, order_id, shipper_id, driver_id, amount_etb, platform_fee_etb, driver_payout_etb,
        provider, provider_tx_ref, bank_account_ref, gateway_mode, status, receipt_note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [
        'pay-modjo-001', 'ord-modjo-001', shipper1Id, driver1Id,
        142000, 7100, 134900, 'chapa', 'CHAPA-TX-9920148', '', 'escrow_seed', 'escrow_held',
        'Escrow funded via Chapa Ethiopia merchant checkout',
      ]
    );
    await tx.execute(
      `INSERT INTO payments (
        id, order_id, shipper_id, driver_id, amount_etb, platform_fee_etb, driver_payout_etb,
        provider, provider_tx_ref, bank_account_ref, gateway_mode, status, receipt_note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [
        'pay-jimma-002', 'ord-jimma-002', shipper1Id, driver2Id,
        92000, 4600, 87400, 'telebirr', 'TB-ET-5582019', '', 'escrow_seed', 'released',
        'Telebirr settlement released after Kaliti ECX delivery confirmation',
      ]
    );

    const txSeed = [
      ['tx-1', 'pay-modjo-001', 'ord-modjo-001', shipper1Id, 'escrow_deposit', 142000, 'NOC-TX-1001', 'Chapa escrow deposit for NOC-ET-8421'],
      ['tx-2', 'pay-jimma-002', 'ord-jimma-002', shipper1Id, 'escrow_deposit', 92000, 'NOC-TX-1002', 'Telebirr escrow deposit for NOC-ET-7310'],
      ['tx-3', 'pay-jimma-002', 'ord-jimma-002', driver2Id, 'driver_payout', 87400, 'NOC-TX-1003', 'Net driver payout (95%) for NOC-ET-7310'],
      ['tx-4', 'pay-jimma-002', 'ord-jimma-002', shipper1Id, 'platform_fee', 4600, 'NOC-TX-1004', 'NOC 5% platform escrow fee for NOC-ET-7310'],
    ];

    for (const item of txSeed) {
      await tx.execute(
        `INSERT INTO transactions (id, payment_id, order_id, user_id, tx_type, amount_etb, currency, reference_code, description)
         VALUES (?, ?, ?, ?, ?, ?, 'ETB', ?, ?) ON CONFLICT (id) DO NOTHING`,
        item
      );
    }

    await tx.execute(
      `INSERT INTO reviews (id, order_id, reviewer_id, reviewee_id, rating, comment)
       VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      ['rev-1', 'ord-jimma-002', shipper1Id, driver2Id, 5, 'On-time arrival at Kaliti ECX with zero moisture damage on all 320 coffee bags.']
    );

    await tx.execute(
      `INSERT INTO audit_logs (id, actor_user_id, actor_role, action, entity_type, entity_id, details_json, ip_address)
       VALUES (?, NULL, 'system', 'DATABASE_INITIALIZED', 'system', 'noc-db', ?, '127.0.0.1')`,
      [randomUUID(), JSON.stringify({ engine: getDbEngine(), corridorsSeeded: 5, activeOrders: 2 })]
    );
  });
}
