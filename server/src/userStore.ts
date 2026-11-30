import { Pool } from 'pg';
import { readDb, readDbUsers, writeDb } from './db';
import { User } from './types';

// User accounts live in Postgres when DATABASE_URL is set (durable across
// deploys/restarts — the fix for logins being wiped on ephemeral disks),
// and fall back to the JSON file DB otherwise (local dev, Render).
// The tracker (applications / referrals / assessments) lives in Postgres
// too when DATABASE_URL is set (see trackerStore.ts) and falls back to the
// JSON file otherwise. The JSON file is seeded from the repo on deploy and
// refreshed nightly from the ledger, so its records carry userId null
// until the first (owner) account claims them — see claimLegacyRecordsIfOwner.

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();

let pool: Pool | null = null;
let tableReady: Promise<void> | null = null;

export function getPool(): Pool | null {
  if (!DATABASE_URL) return null;
  if (!pool) {
    const ssl =
      process.env.PG_SSL === 'true' || /sslmode=require/i.test(DATABASE_URL)
        ? { rejectUnauthorized: false }
        : undefined;
    pool = new Pool({ connectionString: DATABASE_URL, ssl, max: 5 });
    pool.on('error', (err) =>
      console.error('[userStore] pg pool error', err)
    );
  }
  return pool;
}

export function usesPostgres(): boolean {
  return DATABASE_URL.length > 0;
}

async function ensureUsersTable(): Promise<void> {
  const p = getPool();
  if (!p) return;
  if (!tableReady) {
    tableReady = (async () => {
      await p.query(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          headline TEXT NOT NULL DEFAULT '',
          "passwordHash" TEXT NOT NULL,
          "createdAt" BIGINT NOT NULL
        )
      `);
    })().catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  await tableReady;
}

function rowToUser(row: any): User {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    email: String(row.email || '').toLowerCase(),
    headline: String(row.headline || ''),
    passwordHash: String(row.passwordHash || ''),
    createdAt: Number(row.createdAt) || Date.now(),
  };
}

export async function listUsers(): Promise<User[]> {
  const p = getPool();
  if (!p) return readDbUsers();
  await ensureUsersTable();
  const { rows } = await p.query(
    'SELECT id, name, email, headline, "passwordHash", "createdAt" FROM users ORDER BY "createdAt" ASC'
  );
  return rows.map(rowToUser);
}

export async function countUsers(): Promise<number> {
  const p = getPool();
  if (!p) return readDbUsers().length;
  await ensureUsersTable();
  const { rows } = await p.query('SELECT COUNT(*)::int AS n FROM users');
  return rows[0]?.n ?? 0;
}

export async function findUserByEmail(
  email: string
): Promise<User | undefined> {
  const normalized = email.trim().toLowerCase();
  const p = getPool();
  if (!p) return readDbUsers().find((u) => u.email === normalized);
  await ensureUsersTable();
  const { rows } = await p.query(
    'SELECT id, name, email, headline, "passwordHash", "createdAt" FROM users WHERE email = $1 LIMIT 1',
    [normalized]
  );
  return rows.length ? rowToUser(rows[0]) : undefined;
}

export async function findUserById(id: string): Promise<User | undefined> {
  const p = getPool();
  if (!p) return readDbUsers().find((u) => u.id === id);
  await ensureUsersTable();
  const { rows } = await p.query(
    'SELECT id, name, email, headline, "passwordHash", "createdAt" FROM users WHERE id = $1 LIMIT 1',
    [id]
  );
  return rows.length ? rowToUser(rows[0]) : undefined;
}

let jsonUserMutationTail = Promise.resolve();

export async function createUser(user: User): Promise<boolean> {
  const p = getPool();
  if (!p) {
    const previous = jsonUserMutationTail;
    let release!: () => void;
    jsonUserMutationTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      const db = readDb();
      if (db.users.some((existing) => existing.email === user.email)) {
        return false;
      }
      db.users.push(user);
      writeDb(db);
      return true;
    } finally {
      release();
    }
  }
  await ensureUsersTable();
  const result = await p.query(
    'INSERT INTO users (id, name, email, headline, "passwordHash", "createdAt") VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (email) DO NOTHING RETURNING id',
    [
      user.id,
      user.name,
      user.email,
      user.headline || '',
      user.passwordHash,
      user.createdAt,
    ]
  );
  return result.rowCount === 1;
}
