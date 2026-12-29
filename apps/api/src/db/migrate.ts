import { getDb, runMigrations } from './client.js';

async function main() {
  const db = getDb();
  console.log('Running PostgreSQL / Supabase migrations...');
  await runMigrations(db);
  console.log('Migrations & default seed completed successfully.');
  if (db.end) await db.end();
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
