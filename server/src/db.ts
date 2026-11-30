import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  ApplicationStatus,
  AssessmentItem,
  AssessmentType,
  DatabaseSchema,
  JobApplication,
  PlatformType,
  ReferralContact,
  ReferralStage,
  WorkType,
} from './types';

// The JSON file is the local-dev / fallback store. Its path can be
// overridden for tests (JOBRADAR_DB_FILE / JOBRADAR_DB_BAK); the Postgres
// tracker store (trackerStore.ts) is used when DATABASE_URL is set.
const DB_FILE_PATH =
  (process.env.JOBRADAR_DB_FILE || '').trim() ||
  path.join(__dirname, '..', 'data', 'db.json');
const DB_BAK_PATH =
  (process.env.JOBRADAR_DB_BAK || '').trim() || `${DB_FILE_PATH}.bak`;
const DB_TMP_PATH = `${DB_FILE_PATH}.tmp`;

const VALID_STATUSES: ApplicationStatus[] = [
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
];

const VALID_WORK_TYPES: WorkType[] = ['On-site', 'Hybrid', 'Remote'];

const VALID_PLATFORMS: PlatformType[] = [
  'Naukri',
  'Indeed',
  'LinkedIn',
  'Referral',
  'Company site',
  'Instahyre',
  'Wellfound',
  'Internshala',
  'Hirist',
  'foundit',
  'Other',
];

const VALID_ASSESSMENT_TYPES: AssessmentType[] = [
  'Assessment',
  'Take-home',
  'Interview',
  'Follow-up',
];

const VALID_REFERRAL_STAGES: ReferralStage[] = [
  'Invited',
  'Accepted',
  'Referred',
  'HR Contacted',
  'Closed',
];

export function getLocalDateString(daysAgo = 0): string {
  const now = new Date();
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysAgo
  );
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// ==================== stable ids ====================
// Records in db.json carry NO id/createdAt/userId, so the old code minted an
// id from Date.now() on every read: client-held ids went stale and
// PUT/PATCH/DELETE 404'd. Ids are now DERIVED deterministically from the
// record's own duplicate key (company+role+date), so the same row always
// gets the same id on every read, on every machine. An explicit id (written
// by the UI or by Postgres) is always kept. The derivation is exported so
// the nightly ledger writer can mint the same ids when it writes
// applicationId onto assessments.
function stableId(prefix: string, key: string): string {
  const hash = crypto
    .createHash('sha1')
    .update(key)
    .digest('hex')
    .slice(0, 16);
  return `${prefix}-${hash}`;
}

function normPart(s: string): string {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function deriveApplicationId(raw: {
  company?: string;
  role?: string;
  dateApplied?: string;
  date?: string;
  userId?: string | null;
}): string {
  const date = String(raw.dateApplied || raw.date || '').trim();
  return stableId(
    'app',
    `${normPart(raw.userId || '')}||${normPart(raw.company || '')}||${normPart(raw.role || '')}||${date}`
  );
}

export function deriveReferralId(raw: {
  name?: string;
  company?: string;
  role?: string;
  userId?: string | null;
}): string {
  return stableId(
    'ref',
    `${normPart(raw.userId || '')}||${normPart(raw.name || '')}||${normPart(raw.company || '')}||${normPart(raw.role || '')}`
  );
}

export function deriveAssessmentId(raw: {
  title?: string;
  company?: string;
  deadline?: string;
  userId?: string | null;
}): string {
  return stableId(
    'asmt',
    `${normPart(raw.userId || '')}||${normPart(raw.title || '')}||${normPart(raw.company || '')}||${String(raw.deadline || '').trim()}`
  );
}

// Company names as written by the ledger vary ("Volkswagen Group Digital
// Solutions" vs "Volkswagen", "Acme Technologies Pvt Ltd" vs "Acme").
// Strip the corporate suffixes so the same employer matches itself.
const COMPANY_SUFFIX_RE =
  /\b(pvt|ltd|limited|technologies|technology|solutions|systems|labs|inc|llp|india|private|group|digital|consulting|services)\b/g;

export function normalizeCompanyKey(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(COMPANY_SUFFIX_RE, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Platform backfill: the ledger writes the channel into the notes
// ("Applied via Internshala 1793810709", "Applied via Hirist 1668404",
// "foundit Applied dashboard ..."). When the stored platform is missing or
// 'Other', recover it from the notes (or source) instead of losing it.
function backfillPlatform(raw: Record<string, any>): PlatformType | null {
  const hay = `${String(raw.notes || '')} ${String(raw.source || '')}`;
  if (/applied via internshala/i.test(hay)) return 'Internshala';
  if (/applied via hirist/i.test(hay)) return 'Hirist';
  if (/\bfoundit\b/i.test(hay)) return 'foundit';
  return null;
}

// BIGINT datetime columns (createdAt, completedAt, nextStepCompletedAt) must
// receive epoch millis, but db.json / UI payloads sometimes carry ISO strings
// ("2026-11-09T21:38"). Passing one raw to Postgres aborts the whole sync
// transaction (22P02) and leaves the tables empty, so the dashboard reads 0.
// Coerce here, once, at the normalize choke point every inbound record
// passes through.
export function toEpochMs(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === 'string') {
    const t = v.trim();
    if (t === '') return null;
    const asNum = Number(t);
    if (Number.isFinite(asNum)) return Math.trunc(asNum);
    const parsed = Date.parse(t);
    if (Number.isFinite(parsed)) return parsed;
    return null;
  }
  return null;
}

export function normalizeApplication(
  raw: Record<string, any>,
  idx = 0
): JobApplication {
  const rawPlatform = String(raw.platform || raw.source || '').trim();
  let platform: PlatformType;
  // 'Other' means "unknown channel" — if the notes name the real channel,
  // recover it instead of keeping the lossy value.
  if (
    rawPlatform &&
    rawPlatform !== 'Other' &&
    VALID_PLATFORMS.includes(rawPlatform as PlatformType)
  ) {
    platform = rawPlatform as PlatformType;
  } else {
    platform = backfillPlatform(raw) || 'Other';
  }

  // Work type is UNKNOWN when the ledger does not state it (803 of 962 rows
  // carry no workType). It must stay null — defaulting it to 'On-site'
  // invented a fact on most of the tracker.
  const rawWorkType = String(raw.workType || '').trim();
  const workType: WorkType | null = VALID_WORK_TYPES.includes(
    rawWorkType as WorkType
  )
    ? (rawWorkType as WorkType)
    : null;

  const rawStatus = String(raw.status || 'Applied').trim();
  const status: ApplicationStatus = VALID_STATUSES.includes(
    rawStatus as ApplicationStatus
  )
    ? (rawStatus as ApplicationStatus)
    : 'Applied';

  const rawDate = String(raw.dateApplied || raw.date || '').trim();
  const dateApplied = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : getLocalDateString(0);

  const link = String(raw.link || raw.applicationLink || '').trim();

  // Priority: an explicit value wins; Internshala-sourced rows default to
  // 'minor' (owner rule, 20 Nov 2026); everything else is 'normal'.
  const rawPriority = String(raw.priority || '').trim().toLowerCase();
  const priority: 'high' | 'normal' | 'minor' =
    rawPriority === 'minor' || rawPriority === 'normal' || rawPriority === 'high'
      ? (rawPriority as 'high' | 'normal' | 'minor')
      : platform === 'Internshala'
        ? 'minor'
        : 'normal';

  const rawNextType = String(raw.nextStepType || '').trim();
  const nextStepType: AssessmentType | '' = VALID_ASSESSMENT_TYPES.includes(
    rawNextType as AssessmentType
  )
    ? (rawNextType as AssessmentType)
    : '';

  return {
    id: String(raw.id || deriveApplicationId(raw)),
    userId: raw.userId ? String(raw.userId) : null,
    company: String(raw.company || 'Unnamed Company').trim(),
    role: String(raw.role || '').trim(),
    location: String(raw.location || '').trim(),
    workType,
    platform,
    source: platform,
    dateApplied,
    status,
    link,
    applicationLink: link,
    salary: String(raw.salary || '').trim(),
    notes: String(raw.notes || '').trim(),
    prepNotes: String(raw.prepNotes || '').trim(),
    nextStepType,
    nextStepDatetime: nextStepType ? String(raw.nextStepDatetime || '').trim() : '',
    nextStepLink: nextStepType ? String(raw.nextStepLink || '').trim() : '',
    nextStepDone: nextStepType ? Boolean(raw.nextStepDone) : false,
    nextStepCompletedAt: toEpochMs(raw.nextStepCompletedAt),
    completedSteps: Array.isArray(raw.completedSteps) ? raw.completedSteps : [],
    createdAt: Number(raw.createdAt) || Date.now(),
    priority,
  };
}

export function normalizeReferral(
  raw: Record<string, any>,
  idx = 0
): ReferralContact {
  const rawStage = String(raw.stage || raw.status || 'Invited').trim();
  const stage: ReferralStage = VALID_REFERRAL_STAGES.includes(
    rawStage as ReferralStage
  )
    ? (rawStage as ReferralStage)
    : 'Invited';

  const rawDate = String(raw.dateLastContact || raw.date || '').trim();
  const dateLastContact = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : getLocalDateString(0);

  return {
    id: String(raw.id || deriveReferralId(raw)),
    userId: raw.userId ? String(raw.userId) : null,
    name: String(raw.name || 'Unnamed Contact').trim(),
    company: String(raw.company || 'Unnamed Company').trim(),
    role: String(raw.role || '').trim(),
    stage,
    status: stage,
    dateLastContact,
    contactLink: String(raw.contactLink || raw.link || '').trim(),
    notes: String(raw.notes || '').trim(),
    createdAt: Number(raw.createdAt) || Date.now(),
  };
}

export function normalizeAssessment(
  raw: Record<string, any>,
  idx = 0
): AssessmentItem {
  const rawType = String(raw.type || 'Assessment').trim();
  const type: AssessmentType = VALID_ASSESSMENT_TYPES.includes(
    rawType as AssessmentType
  )
    ? (rawType as AssessmentType)
    : 'Assessment';

  return {
    id: String(raw.id || deriveAssessmentId(raw)),
    userId: raw.userId ? String(raw.userId) : null,
    title: String(raw.title || `${type} Round`).trim(),
    company: String(raw.company || 'Unnamed Company').trim(),
    role: String(raw.role || '').trim(),
    deadline: String(raw.deadline || '').trim(),
    type,
    link: String(raw.link || '').trim(),
    done: Boolean(raw.done),
    completedAt: toEpochMs(raw.completedAt),
    applicationId: raw.applicationId ? String(raw.applicationId) : undefined,
    notes: String(raw.notes || '').trim(),
    createdAt: Number(raw.createdAt) || Date.now(),
  };
}

export function getApplicationDuplicateKey(app: {
  company?: string;
  role?: string;
  dateApplied?: string;
  date?: string;
}): string {
  const company = String(app.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const role = String(app.role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const date = String(app.dateApplied || app.date || '').trim();
  return `${company}||${role}||${date}`;
}

export function getReferralDuplicateKey(ref: {
  name?: string;
  company?: string;
  role?: string;
}): string {
  const name = String(ref.name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const company = String(ref.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const role = String(ref.role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return `${name}||${company}||${role}`;
}

export function getAssessmentDuplicateKey(asmt: {
  title?: string;
  company?: string;
  deadline?: string;
}): string {
  const title = String(asmt.title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const company = String(asmt.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const deadline = String(asmt.deadline || '').trim();
  return `${title}||${company}||${deadline}`;
}

// ==================== assessment -> application linking ====================
// The ledger is supposed to write applicationId onto assessments, but today
// 0 of 50 carry one, so the evidence-based stage logic never fires. Until
// the writer does, resolve the link on read — conservatively: only when
// exactly ONE application matches the assessment's (normalised) company AND
// the assessment deadline falls on/after that application's date. An
// existing applicationId is always kept; ambiguous or unmatched assessments
// stay unlinked rather than linked wrongly.
export function resolveAssessmentLinks(
  assessments: AssessmentItem[],
  applications: JobApplication[]
): AssessmentItem[] {
  const byCompany = new Map<string, JobApplication[]>();
  for (const a of applications) {
    const key = normalizeCompanyKey(a.company);
    if (!key) continue;
    const arr = byCompany.get(key) || [];
    arr.push(a);
    byCompany.set(key, arr);
  }
  return assessments.map((s) => {
    if (s.applicationId) return s;
    const key = normalizeCompanyKey(s.company);
    if (!key) return s;
    const deadline = String(s.deadline || '').slice(0, 10);
    const candidates = (byCompany.get(key) || []).filter(
      (a) => !deadline || !a.dateApplied || deadline >= a.dateApplied
    );
    if (candidates.length !== 1) return s;
    return { ...s, applicationId: candidates[0].id };
  });
}

// ==================== response stats ====================
// A reply is any employer response: progressed (Assessment / Interview /
// Offer, or evidence of one) OR Rejected. The old code counted only the
// progressed set, so a tracker with 58 rejections and no interviews read
// 0.0%. Both figures are returned so the UI can show "responded" and
// "progressed" separately.
export interface ResponseStats {
  total: number;
  respondedCount: number;
  respondedRate: number;
  progressedCount: number;
  progressedRate: number;
  rejectedCount: number;
}

const PROGRESS_TYPES: AssessmentType[] = ['Assessment', 'Take-home', 'Interview'];

export function computeResponseStats(
  apps: Array<{
    status?: string;
    nextStepType?: string;
    nextStepDone?: boolean;
    completedSteps?: Array<{ type?: string }>;
    id?: string;
  }>,
  assessments: Array<{ applicationId?: string; type?: string }>
): ResponseStats {
  const linkedByApp = new Map<string, Array<{ type?: string }>>();
  for (const s of assessments || []) {
    if (!s.applicationId) continue;
    const arr = linkedByApp.get(s.applicationId) || [];
    arr.push(s);
    linkedByApp.set(s.applicationId, arr);
  }
  const isProgressed = (a: {
    status?: string;
    nextStepType?: string;
    nextStepDone?: boolean;
    completedSteps?: Array<{ type?: string }>;
    id?: string;
  }): boolean => {
    if (
      a.status === 'Assessment' ||
      a.status === 'Interview' ||
      a.status === 'Offer'
    ) {
      return true;
    }
    if (
      a.nextStepType &&
      (PROGRESS_TYPES as string[]).includes(a.nextStepType)
    ) {
      return true;
    }
    if (
      Array.isArray(a.completedSteps) &&
      a.completedSteps.some((s) =>
        (PROGRESS_TYPES as string[]).includes(String(s.type || ''))
      )
    ) {
      return true;
    }
    const linked = (a.id && linkedByApp.get(a.id)) || [];
    return linked.some((s) =>
      (PROGRESS_TYPES as string[]).includes(String(s.type || ''))
    );
  };
  const total = apps.length;
  let progressedCount = 0;
  let rejectedCount = 0;
  for (const a of apps) {
    if (isProgressed(a)) progressedCount++;
    if (a.status === 'Rejected') rejectedCount++;
  }
  const respondedCount = apps.filter(
    (a) => isProgressed(a) || a.status === 'Rejected'
  ).length;
  const rate = (n: number) =>
    total > 0 ? Math.round((n / total) * 1000) / 10 : 0;
  return {
    total,
    respondedCount,
    respondedRate: rate(respondedCount),
    progressedCount,
    progressedRate: rate(progressedCount),
    rejectedCount,
  };
}

// ==================== file store (atomic + backed up) ====================
function parseDbFile(file: string): DatabaseSchema | null {
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      users: Array.isArray(parsed.users)
        ? parsed.users.map((u: any) => ({
            id: String(u.id),
            name: String(u.name || ''),
            email: String(u.email || '').toLowerCase(),
            headline: String(u.headline || ''),
            passwordHash: String(u.passwordHash || ''),
            createdAt: Number(u.createdAt) || Date.now(),
          }))
        : [],
      applications: Array.isArray(parsed.applications)
        ? parsed.applications.map((a: any, i: number) => normalizeApplication(a, i))
        : [],
      referrals: Array.isArray(parsed.referrals)
        ? parsed.referrals.map((r: any, i: number) => normalizeReferral(r, i))
        : [],
      assessments: Array.isArray(parsed.assessments)
        ? parsed.assessments.map((s: any, i: number) => normalizeAssessment(s, i))
        : [],
    };
  } catch {
    return null;
  }
}

let dbSnapshot: { revision: string; data: DatabaseSchema } | undefined;

function readDbSnapshot(): DatabaseSchema {
  try {
    if (!fs.existsSync(DB_FILE_PATH)) {
      const empty: DatabaseSchema = {
        users: [],
        applications: [],
        referrals: [],
        assessments: [],
      };
      writeDb(empty);
      return empty;
    }
    const stat = fs.statSync(DB_FILE_PATH, { bigint: true });
    const revision = `${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
    if (dbSnapshot?.revision === revision) return dbSnapshot.data;
    const parsed = parseDbFile(DB_FILE_PATH);
    if (parsed) {
      parsed.assessments = resolveAssessmentLinks(
        parsed.assessments,
        parsed.applications
      );
      dbSnapshot = { revision, data: parsed };
      return parsed;
    }
    // Corrupt primary file: restore the backup instead of silently
    // returning an empty database (the old behaviour lost everything).
    console.error(
      '[db] db.json is unparseable — restoring from backup',
      DB_BAK_PATH
    );
    const backup = fs.existsSync(DB_BAK_PATH)
      ? parseDbFile(DB_BAK_PATH)
      : null;
    if (backup) {
      try {
        fs.copyFileSync(DB_BAK_PATH, DB_FILE_PATH);
      } catch {
        // leave the corrupt file in place; the parsed backup is returned
      }
      backup.assessments = resolveAssessmentLinks(
        backup.assessments,
        backup.applications
      );
      return backup;
    }
    return { users: [], applications: [], referrals: [], assessments: [] };
  } catch (err) {
    return { users: [], applications: [], referrals: [], assessments: [] };
  }
}

export function readDb(): DatabaseSchema {
  // Callers can mutate their copy without changing the last saved snapshot.
  return structuredClone(readDbSnapshot());
}

export function readDbUsers(): DatabaseSchema['users'] {
  return structuredClone(readDbSnapshot().users);
}

export function writeDb(data: DatabaseSchema): void {
  const dir = path.dirname(DB_FILE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  // Atomic publish: write the temp file, then rename over the live file, so
  // a crash mid-write never leaves a half-written db.json behind.
  // (Node is single-threaded and writeDb is synchronous, so two writes in
  // this process cannot interleave mid-call; the rename is the atomic step.)
  fs.writeFileSync(DB_TMP_PATH, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(DB_TMP_PATH, DB_FILE_PATH);
  dbSnapshot = undefined;
  // Keep a copy of the last good state: if db.json is ever corrupted
  // afterwards, readDb restores this instead of returning an empty DB.
  try {
    fs.copyFileSync(DB_FILE_PATH, DB_BAK_PATH);
  } catch {
    // A missing .bak is recoverable later; the write itself succeeded.
  }
}
