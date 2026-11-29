// Tracker store — applications / referrals / assessments.
//
// Two modes, same API (mirrors userStore.ts):
//   - Postgres when DATABASE_URL is set: the durable store. Tables are
//     created on first use and seeded from the committed db.json on startup
//     (syncFromJson), so a redeploy no longer wipes the tracker's data or
//     the account that owns it.
//   - JSON file (server/data/db.json) otherwise: the local-dev /
//     no-DATABASE_URL fallback, unchanged behaviour.
//
// The routes in index.ts do read-modify-write on the caller's own rows, so
// the store exposes exactly that: loadTracker(userId) /
// saveTracker(userId, data). saveTracker upserts the caller's rows and
// deletes rows of that user that are no longer present, so PUT/PATCH/DELETE
// keep working with no route-logic changes. Rows are keyed by the STABLE
// derived id (company+role+date, see db.ts deriveApplicationId), so a row
// seeded from db.json and the same row edited in the UI are the same row.
//
// Sync semantics (Postgres mode, on startup): the nightly ledger file is
// the source of truth for CONTENT, so an upsert takes the file's values —
// except (a) a claimed userId is never overwritten by the file's null, (b)
// a status that has progressed further than the file's (e.g. the UI
// recorded an Interview the ledger still shows as Applied) is kept, and
// (c) rows that exist only in Postgres (created in the UI) are never
// deleted by the sync. A sync runs only when the db.json bytes changed
// since the last sync (sha1 in tracker_meta).
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Pool, PoolClient } from 'pg';
import {
  normalizeApplication,
  normalizeAssessment,
  normalizeReferral,
  readDb,
  resolveAssessmentLinks,
  toEpochMs,
  writeDb,
} from './db';
import {
  AssessmentItem,
  DatabaseSchema,
  JobApplication,
  ReferralContact,
} from './types';
import { getPool, usesPostgres } from './userStore';

const DB_JSON_PATH =
  (process.env.JOBRADAR_DB_FILE || '').trim() ||
  path.join(__dirname, '..', 'data', 'db.json');

// Test-only pool override (server/scripts/test-tracker-store.js installs a
// fake pool so the SQL layer is exercised with no live Postgres).
let testPool: Pool | null = null;
export function _setPoolForTests(p: Pool | null): void {
  testPool = p;
}

function pool(): Pool | null {
  return testPool || getPool();
}

export function trackerUsesPostgres(): boolean {
  return usesPostgres() || testPool !== null;
}

let tablesReady: Promise<void> | null = null;

const APP_COLUMNS = [
  'id',
  'userId',
  'company',
  'role',
  'location',
  'workType',
  'platform',
  'source',
  'dateApplied',
  'status',
  'link',
  'applicationLink',
  'salary',
  'notes',
  'prepNotes',
  'nextStepType',
  'nextStepDatetime',
  'nextStepLink',
  'nextStepDone',
  'nextStepCompletedAt',
  'completedSteps',
  'createdAt',
  'priority',
] as const;

const REF_COLUMNS = [
  'id',
  'userId',
  'name',
  'company',
  'role',
  'stage',
  'status',
  'dateLastContact',
  'contactLink',
  'notes',
  'createdAt',
] as const;

const ASMT_COLUMNS = [
  'id',
  'userId',
  'title',
  'company',
  'role',
  'deadline',
  'type',
  'link',
  'done',
  'completedAt',
  'applicationId',
  'notes',
  'createdAt',
] as const;

export async function ensureTrackerTables(): Promise<void> {
  const p = pool();
  if (!p) return;
  if (!tablesReady) {
    tablesReady = (async () => {
      await p.query(`
        CREATE TABLE IF NOT EXISTS applications (
          id TEXT PRIMARY KEY,
          "userId" TEXT,
          company TEXT NOT NULL,
          role TEXT NOT NULL,
          location TEXT NOT NULL,
          "workType" TEXT,
          platform TEXT NOT NULL,
          source TEXT NOT NULL,
          "dateApplied" TEXT NOT NULL,
          status TEXT NOT NULL,
          link TEXT NOT NULL DEFAULT '',
          "applicationLink" TEXT NOT NULL DEFAULT '',
          salary TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          "prepNotes" TEXT NOT NULL DEFAULT '',
          "nextStepType" TEXT NOT NULL DEFAULT '',
          "nextStepDatetime" TEXT NOT NULL DEFAULT '',
          "nextStepLink" TEXT NOT NULL DEFAULT '',
          "nextStepDone" BOOLEAN NOT NULL DEFAULT FALSE,
          "nextStepCompletedAt" BIGINT,
          "completedSteps" JSONB NOT NULL DEFAULT '[]',
          "createdAt" BIGINT NOT NULL,
          priority TEXT
        )`);
      await p.query(`ALTER TABLE applications ADD COLUMN IF NOT EXISTS priority TEXT`);
      await p.query(`
        CREATE TABLE IF NOT EXISTS referrals (
          id TEXT PRIMARY KEY,
          "userId" TEXT,
          name TEXT NOT NULL,
          company TEXT NOT NULL,
          role TEXT NOT NULL,
          stage TEXT NOT NULL,
          status TEXT NOT NULL,
          "dateLastContact" TEXT NOT NULL,
          "contactLink" TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          "createdAt" BIGINT NOT NULL
        )`);
      await p.query(`
        CREATE TABLE IF NOT EXISTS assessments (
          id TEXT PRIMARY KEY,
          "userId" TEXT,
          title TEXT NOT NULL,
          company TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT '',
          deadline TEXT NOT NULL DEFAULT '',
          type TEXT NOT NULL,
          link TEXT NOT NULL DEFAULT '',
          done BOOLEAN NOT NULL DEFAULT FALSE,
          "completedAt" BIGINT,
          "applicationId" TEXT,
          notes TEXT NOT NULL DEFAULT '',
          "createdAt" BIGINT NOT NULL
        )`);
      await p.query(`
        CREATE TABLE IF NOT EXISTS tracker_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )`);
    })().catch((err) => {
      tablesReady = null;
      throw err;
    });
  }
  return tablesReady;
}

function appParams(a: JobApplication): unknown[] {
  return [
    a.id,
    a.userId,
    a.company,
    a.role,
    a.location,
    a.workType,
    a.platform,
    a.source,
    a.dateApplied,
    a.status,
    a.link,
    a.applicationLink,
    a.salary,
    a.notes,
    a.prepNotes,
    a.nextStepType,
    a.nextStepDatetime,
    a.nextStepLink,
    a.nextStepDone,
    toEpochMs(a.nextStepCompletedAt),
    JSON.stringify(a.completedSteps || []),
    a.createdAt,
    a.priority || null,
  ];
}

function refParams(r: ReferralContact): unknown[] {
  return [
    r.id,
    r.userId,
    r.name,
    r.company,
    r.role,
    r.stage,
    r.status,
    r.dateLastContact,
    r.contactLink,
    r.notes,
    r.createdAt,
  ];
}

function asmtParams(s: AssessmentItem): unknown[] {
  return [
    s.id,
    s.userId,
    s.title,
    s.company,
    s.role,
    s.deadline,
    s.type,
    s.link,
    s.done,
    toEpochMs(s.completedAt),
    s.applicationId || null,
    s.notes,
    s.createdAt,
  ];
}

function placeholders(n: number, offset = 0): string {
  return Array.from({ length: n }, (_, i) => `$${i + 1 + offset}`).join(', ');
}

function upsertSql(
  table: string,
  columns: readonly string[],
  overrides?: Record<string, string>
): string {
  const cols = columns.map((c) => `"${c}"`).join(', ');
  const sets = columns
    .filter((c) => c !== 'id')
    .map((c) => {
      const expr = overrides && overrides[c] ? overrides[c] : `EXCLUDED."${c}"`;
      return `"${c}" = ${expr}`;
    })
    .join(', ');
  return `INSERT INTO ${table} (${cols}) VALUES (${placeholders(columns.length)}) ON CONFLICT (id) DO UPDATE SET ${sets}`;
}

// Status pipeline rank: a stored status further along than the file's is
// kept on sync (the UI learned of progress the ledger hasn't yet).
const STATUS_RANK: Record<string, number> = {
  Applied: 0,
  Assessment: 1,
  Interview: 2,
  Rejected: 3,
  Withdrawn: 3,
  Offer: 5,
};

function statusGuardSql(): string {
  // Bug3 fix: Offer outranks Rejected/Withdrawn; explicit guard ensures a
  // stale terminal status from db.json can never overwrite a stored Offer.
  const rank = (alias: string) =>
    `CASE ${alias}.status WHEN 'Assessment' THEN 1 WHEN 'Interview' THEN 2 WHEN 'Rejected' THEN 3 WHEN 'Withdrawn' THEN 3 WHEN 'Offer' THEN 5 ELSE 0 END`;
  return `CASE WHEN applications.status = 'Offer' THEN 'Offer' WHEN ${rank('applications')} > ${rank('EXCLUDED')} THEN applications.status ELSE EXCLUDED.status END`;
}

function numOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function rowToApp(row: Record<string, any>): JobApplication {
  return normalizeApplication(
    {
      ...row,
      nextStepCompletedAt: numOrNull(row.nextStepCompletedAt),
      completedSteps:
        typeof row.completedSteps === 'string'
          ? JSON.parse(row.completedSteps)
          : row.completedSteps,
    },
    0
  );
}

function rowToReferral(row: Record<string, any>): ReferralContact {
  return normalizeReferral(row, 0);
}

function rowToAssessment(row: Record<string, any>): AssessmentItem {
  return normalizeAssessment(
    { ...row, completedAt: numOrNull(row.completedAt) },
    0
  );
}

function emptyDb(): DatabaseSchema {
  return { users: [], applications: [], referrals: [], assessments: [] };
}

// Route handlers use a read-modify-write cycle. Serialise those cycles per
// account so two browser tabs cannot both read the same snapshot and have the
// later save silently erase the earlier one.
const mutationTails = new Map<string, Promise<void>>();

export async function withTrackerMutationLock<T>(
  userId: string,
  operation: () => Promise<T>
): Promise<T> {
  const previous = mutationTails.get(userId);
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  mutationTails.set(userId, current);

  if (previous) await previous;
  const p = pool();
  let lockClient: PoolClient | null = null;
  try {
    if (p) {
      lockClient = await p.connect();
      await lockClient.query(
        'SELECT pg_advisory_lock(hashtext($1))',
        [`jobradar-tracker:${userId}`]
      );
    }
    return await operation();
  } finally {
    if (lockClient) {
      try {
        await lockClient.query(
          'SELECT pg_advisory_unlock(hashtext($1))',
          [`jobradar-tracker:${userId}`]
        );
      } finally {
        lockClient.release();
      }
    }
    release();
    if (mutationTails.get(userId) === current) mutationTails.delete(userId);
  }
}

export async function loadTracker(userId: string): Promise<DatabaseSchema> {
  const p = pool();
  if (!p) {
    const db = readDb();
    const applications = db.applications.filter((a) => a.userId === userId);
    return {
      users: db.users,
      applications,
      referrals: db.referrals.filter((r) => r.userId === userId),
      assessments: resolveAssessmentLinks(
        db.assessments.filter((s) => s.userId === userId),
        applications
      ),
    };
  }
  await ensureTrackerTables();
  const [apps, refs, asmts] = await Promise.all([
    p.query('SELECT * FROM applications WHERE "userId" = $1', [userId]),
    p.query('SELECT * FROM referrals WHERE "userId" = $1', [userId]),
    p.query('SELECT * FROM assessments WHERE "userId" = $1', [userId]),
  ]);
  const applications = apps.rows.map(rowToApp);
  const assessments = resolveAssessmentLinks(
    asmts.rows.map(rowToAssessment),
    applications
  );
  const db = emptyDb();
  db.applications = applications;
  db.referrals = refs.rows.map(rowToReferral);
  db.assessments = assessments;
  return db;
}

async function withTx<T>(
  p: Pool,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await p.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // rollback best-effort
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function saveTracker(
  userId: string,
  data: DatabaseSchema
): Promise<void> {
  const p = pool();
  if (!p) {
    const db = readDb();
    db.applications = [
      ...db.applications.filter((a) => a.userId !== userId),
      ...data.applications,
    ];
    db.referrals = [
      ...db.referrals.filter((r) => r.userId !== userId),
      ...data.referrals,
    ];
    db.assessments = [
      ...db.assessments.filter((s) => s.userId !== userId),
      ...data.assessments,
    ];
    writeDb(db);
    return;
  }
  await ensureTrackerTables();
  await withTx(p, async (client) => {
    for (const a of data.applications) {
      await client.query(upsertSql('applications', APP_COLUMNS), appParams(a));
    }
    for (const r of data.referrals) {
      await client.query(upsertSql('referrals', REF_COLUMNS), refParams(r));
    }
    for (const s of data.assessments) {
      await client.query(upsertSql('assessments', ASMT_COLUMNS), asmtParams(s));
    }
    // Delete this user's rows that are no longer present (PUT/DELETE).
    const del = async (table: string, ids: string[]) => {
      if (ids.length === 0) {
        await client.query(
          `DELETE FROM ${table} WHERE "userId" = $1`,
          [userId]
        );
      } else {
        await client.query(
          `DELETE FROM ${table} WHERE "userId" = $1 AND id <> ALL($2)`,
          [userId, ids]
        );
      }
    };
    await del(
      'applications',
      data.applications.map((a) => a.id)
    );
    await del(
      'referrals',
      data.referrals.map((r) => r.id)
    );
    await del(
      'assessments',
      data.assessments.map((s) => s.id)
    );
  });
}

// First (owner) account claims any unclaimed legacy records (userId null).
// Returns the number of rows claimed.
export async function claimLegacyRecords(userId: string): Promise<number> {
  const p = pool();
  if (!p) {
    const db = readDb();
    let claimed = 0;
    for (const a of db.applications)
      if (!a.userId) {
        a.userId = userId;
        claimed++;
      }
    for (const r of db.referrals)
      if (!r.userId) {
        r.userId = userId;
        claimed++;
      }
    for (const s of db.assessments)
      if (!s.userId) {
        s.userId = userId;
        claimed++;
      }
    if (claimed > 0) writeDb(db);
    return claimed;
  }
  await ensureTrackerTables();
  const out = await withTx(p, async (client) => {
    let claimed = 0;
    for (const table of ['applications', 'referrals', 'assessments']) {
      const res = await client.query(
        `UPDATE ${table} SET "userId" = $1 WHERE "userId" IS NULL`,
        [userId]
      );
      claimed += res.rowCount || 0;
    }
    return claimed;
  });
  return out;
}

function dbJsonSha1(): string | null {
  try {
    const bytes = fs.readFileSync(DB_JSON_PATH);
    return crypto.createHash('sha1').update(bytes).digest('hex');
  } catch {
    return null;
  }
}

// Seed / re-sync the Postgres tables from the committed db.json. Runs only
// when the file bytes changed since the last sync. Never deletes rows, so
// UI-only records survive; a claimed userId is never overwritten by the
// file's null; a further-along status is kept (see statusGuardSql).
export async function syncFromJson(): Promise<{
  synced: boolean;
  upserted: number;
}> {
  const p = pool();
  if (!p) return { synced: false, upserted: 0 };
  await ensureTrackerTables();
  const sha = dbJsonSha1();
  if (!sha) return { synced: false, upserted: 0 };
  const meta = await p.query(
    'SELECT value FROM tracker_meta WHERE key = $1',
    ['dbjson_sha1']
  );
  if (meta.rows.length > 0 && meta.rows[0].value === sha) {
    return { synced: false, upserted: 0 };
  }
  const db = readDb();
  let upserted = 0;
  await withTx(p, async (client) => {
    for (const a of db.applications) {
      await client.query(
        upsertSql('applications', APP_COLUMNS, {
          userId: 'COALESCE(applications."userId", EXCLUDED."userId")',
          status: statusGuardSql(),
        }),
        appParams(a)
      );
      upserted++;
    }
    for (const r of db.referrals) {
      await client.query(
        upsertSql('referrals', REF_COLUMNS, {
          userId: 'COALESCE(referrals."userId", EXCLUDED."userId")',
        }),
        refParams(r)
      );
      upserted++;
    }
    for (const s of db.assessments) {
      await client.query(
        upsertSql('assessments', ASMT_COLUMNS, {
          userId: 'COALESCE(assessments."userId", EXCLUDED."userId")',
        }),
        asmtParams(s)
      );
      upserted++;
    }
    await client.query(
      `INSERT INTO tracker_meta (key, value) VALUES ('dbjson_sha1', $1)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [sha]
    );
  });
  return { synced: true, upserted };
}

export { STATUS_RANK };

// Delete assessments whose deadline has passed and which were never
// completed — INTERNSHALA-PLATFORM assessments only. Internshala
// assessments are owner-skipped by standing rule (never sat, never
// re-flagged), so an expired one is dead by definition (20 Nov 2026:
// ProEducator / Stanza were expired yet still listed). Runs on startup
// and once a day so the tracker stays current without manual cleanup.
// Other platforms are NOT auto-deleted: an overdue assessment there can
// still be a live thread (interview done awaiting outcome, assignment
// submitted, BGV underway — e.g. Volkswagen, BIZTELAI, AccuKnox,
// PariStay), so deleting those would destroy live tracking. Returns how
// many were removed. Postgres rows are deleted; the JSON file is
// rewritten without them too, and the exclusions file keeps the nightly
// refresh from re-adding them.
export async function deleteExpiredAssessments(): Promise<number> {
  const nowIso = new Date().toISOString();
  const isInternshala = (s: { link?: string; notes?: string; title?: string; company?: string }) =>
    /internshala/i.test(
      `${s.link || ''} ${s.notes || ''} ${s.title || ''} ${s.company || ''}`
    );
  let removed = 0;
  const p = pool();
  if (p) {
    await ensureTrackerTables();
    const all = await p.query(
      `SELECT id, title, company, link FROM assessments WHERE deadline IS NOT NULL AND deadline <> '' AND done = false AND deadline < $1`,
      [nowIso]
    );
    const ids = all.rows.filter((r: { link?: string; title?: string; company?: string }) => isInternshala(r)).map((r: { id: string }) => r.id);
    if (ids.length > 0) {
      const res = await p.query(`DELETE FROM assessments WHERE id = ANY($1)`, [ids]);
      removed = res.rowCount ?? 0;
    }
  }
  // Keep the JSON file in sync (source of truth for the nightly refresh).
  const db = readDb();
  const before = db.assessments.length;
  db.assessments = db.assessments.filter((s) => {
    if (!isInternshala(s) || !s.deadline || s.done) return true;
    const ms = new Date(s.deadline).getTime();
    if (Number.isNaN(ms)) return true; // Bug5 fix: keep malformed dates instead of crashing
    return new Date(ms).toISOString() >= nowIso;
  });
  const fileRemoved = before - db.assessments.length;
  if (fileRemoved > 0) writeDb(db);
  const total = Math.max(removed, fileRemoved);
  if (total > 0) console.log(`[tracker] removed ${total} expired Internshala assessment(s)`);
  return total;
}
