import pg from 'pg';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { getConfig } from '../env.js';

const { Pool } = pg;
const __dirname = dirname(fileURLToPath(import.meta.url));
export const SCHEMA_SQL_PATH = resolve(__dirname, './schema.postgres.sql');

export const LOCAL_USER_ID = 'default-user';
export const LOCAL_WORKSPACE_ID = 'default-workspace';

export interface QueryResultLike<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number | null;
}

export interface DbClientLike {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResultLike<T>>;
  end?: () => Promise<void>;
}

let poolInstance: DbClientLike | null = null;

function needsSsl(databaseUrl: string): boolean {
  return /supabase\.co|supabase\.com|sslmode=require/i.test(databaseUrl);
}

export function getDb(): DbClientLike {
  if (poolInstance) return poolInstance;
  const cfg = getConfig();
  if (!cfg.databaseUrl) {
    throw new Error(
      'DATABASE_URL belum diisi. Salin .env.example menjadi .env lalu isi URI Supabase atau Docker PostgreSQL.'
    );
  }
  const pool = new Pool({
    connectionString: cfg.databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: needsSsl(cfg.databaseUrl) ? { rejectUnauthorized: false } : undefined,
  });
  poolInstance = pool as unknown as DbClientLike;
  return poolInstance;
}

/** Used strictly by automated unit tests to inject a pg-mem Pool. */
export function setDbForTest(client: DbClientLike | null) {
  poolInstance = client;
}

export async function runMigrations(db: DbClientLike = getDb()) {
  const sql = readFileSync(SCHEMA_SQL_PATH, 'utf-8');
  await db.query(sql);
  await seedDefaults(db);
}

export async function seedDefaults(db: DbClientLike = getDb()) {
  await db.query(
    `INSERT INTO users (id, name, email, role, onboarding_completed)
     VALUES ($1, $2, $3, 'user', true)
     ON CONFLICT (id) DO NOTHING`,
    [LOCAL_USER_ID, 'Workspace Owner', 'owner@desainview.app']
  );

  await db.query(
    `INSERT INTO credit_ledger (id, user_id, bucket, entry_type, amount, ref_type, ref_id, idempotency_key)
     VALUES ($1, $2, 'design_free', 'grant', 500, 'seed', 'initial', 'seed:initial:grant')
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [randomUUID(), LOCAL_USER_ID]
  );
}
