import 'dotenv/config';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  closeDatabase,
  getDbEngine,
  getDbPath,
  getPgPool,
  runPostgresMigrations,
} from './database.ts';

const TABLE_ORDER = [
  'users',
  'refresh_tokens',
  'shipper_profiles',
  'driver_profiles',
  'vehicles',
  'cargo_requests',
  'driver_bids',
  'transport_orders',
  'gps_tracking_logs',
  'payments',
  'payment_webhook_events',
  'transactions',
  'notifications',
  'reviews',
  'audit_logs',
  'backup_records',
];

const BOOL_COLS = new Set(['is_verified', 'is_active', 'revoked', 'is_read', 'is_offline_queued', 'signature_valid']);

async function migrateExistingSqliteToPostgres() {
  if (getDbEngine() !== 'postgres') {
    console.error('ERROR: Set DATABASE_URL (or PGHOST/PGUSER/PGPASSWORD/PGDATABASE) before migrating to PostgreSQL.');
    process.exit(1);
  }

  const sqlitePath = getDbPath();
  if (!fs.existsSync(sqlitePath)) {
    console.error(`No SQLite database found at ${sqlitePath}. Running schema migrations only.`);
    await runPostgresMigrations();
    await closeDatabase();
    return;
  }

  console.log(`Reading existing data from ${sqlitePath}...`);
  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  await runPostgresMigrations();

  const pool = getPgPool();
  const client = await pool.connect();
  const migratedCounts: Record<string, number> = {};

  try {
    await client.query('BEGIN');
    for (const table of TABLE_ORDER) {
      let rows: Array<Record<string, unknown>> = [];
      try {
        rows = sqlite.prepare(`SELECT * FROM ${table}`).all() as Array<Record<string, unknown>>;
      } catch {
        continue;
      }
      let inserted = 0;
      for (const row of rows) {
        const cols = Object.keys(row);
        const vals = cols.map((c) => (BOOL_COLS.has(c) ? Boolean(row[c]) : row[c]));
        const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
        const colList = cols.map((c) => `"${c}"`).join(', ');
        const sql = `INSERT INTO ${table} (${colList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`;
        const res = await client.query(sql, vals);
        inserted += res.rowCount ?? 0;
      }
      migratedCounts[table] = inserted;
    }
    await client.query('COMMIT');
    console.log('Non-destructive SQLite -> Cloud PostgreSQL migration complete (existing data preserved):');
    console.log(JSON.stringify(migratedCounts, null, 2));
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    sqlite.close();
    await closeDatabase();
  }
}

migrateExistingSqliteToPostgres().catch((err) => {
  console.error('SQLite -> PostgreSQL migration failed:', err);
  process.exit(1);
});
