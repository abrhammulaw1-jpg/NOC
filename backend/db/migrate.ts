import 'dotenv/config';
import { closeDatabase, getDbEngine, initializeDatabase, runPostgresMigrations } from './database.ts';

async function main() {
  const engine = getDbEngine();
  if (engine === 'postgres') {
    const applied = await runPostgresMigrations();
    console.log(
      applied.length > 0
        ? `PostgreSQL migrations applied: ${applied.join(', ')}`
        : 'PostgreSQL schema is already up to date.'
    );
    await initializeDatabase();
  } else {
    console.log('DATABASE_URL / PGHOST not configured — initializing local SQLite schema for preview.');
    await initializeDatabase();
  }
  await closeDatabase();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
