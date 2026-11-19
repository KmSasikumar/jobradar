import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import {
  computeResponseStats,
  getApplicationDuplicateKey,
  getAssessmentDuplicateKey,
  getLocalDateString,
  getReferralDuplicateKey,
  normalizeApplication,
  normalizeAssessment,
  normalizeReferral,
} from './db';
import {
  checkForceAllowed,
  getStoredWalkins,
  noteForceRefresh,
  readCuratedWalkinsFile,
  refreshWalkinsLive,
} from './walkins';
import {
  cityFromCoords,
  listCities,
  loadCityDirectory,
  resolveCitySlug,
} from './companyDirectory';
import { findRecentJob, getJob, scanSummary, startScan } from './companyScan';
import {
  AssessmentItem,
  AssessmentType,
  ImportReport,
  JobApplication,
  User,
} from './types';
import {
  createUser,
  findUserByEmail,
  findUserById,
  listUsers,
} from './userStore';
import {
  claimLegacyRecords,
  deleteExpiredAssessments,
  loadTracker,
  saveTracker,
  syncFromJson,
} from './trackerStore';

const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Helper: parse YYYY-MM-DD to local midnight timestamp
function parseLocalDateMidnight(dateStr: string): number | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const parts = dateStr.trim().split('T')[0].split('-');
  if (parts.length !== 3) return null;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  const dt = new Date(y, m, d);
  return isNaN(dt.getTime()) ? null : dt.getTime();
}

function getDaysSince(dateStr: string): number {
  const ms = parseLocalDateMidnight(dateStr);
  if (ms === null) return 0;
  const now = new Date();
  const todayMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  return Math.round((todayMs - ms) / 86400000);
}

function isAppliedThisWeek(appItem: JobApplication): boolean {
  const days = getDaysSince(appItem.dateApplied);
  return days >= 0 && days < 7;
}

function isAppliedLastWeek(appItem: JobApplication): boolean {
  const days = getDaysSince(appItem.dateApplied);
  return days >= 7 && days < 14;
}

function isTimestampThisWeek(ts?: number | null): boolean {
  if (!ts || isNaN(Number(ts))) return false;
  const now = new Date();
  const todayMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const sixDaysAgoMidnight = todayMidnight - 6 * 86400000;
  return Number(ts) >= sixDaysAgoMidnight && Number(ts) <= now.getTime() + 86400000;
}

// ==================== 1. HEALTH & EXPORT ====================
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'JobRadar Command Center API',
    timestamp: new Date().toISOString(),
  });
});

// ==================== AUTH: multi-user accounts ====================
// Passwords are stored only as bcrypt hashes. Sessions are JWTs (30 days).
// Accounts live in Postgres when DATABASE_URL is set (durable across
// deploys/restarts — the fix for logins being wiped on ephemeral disks);
// otherwise they live in the JSON file DB (local dev, Render).
// The FIRST account ever created claims any unclaimed legacy records
// (userId null) — so the original owner's data moves to their account and
// every later account starts empty. Each account sees only its own records.
// The claim runs on sign-in too, because a redeploy re-seeds the JSON file
// with userId null and the owner must re-claim the records.
const JWT_SECRET =
  process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.JWT_SECRET) {
  console.warn(
    '[auth] JWT_SECRET not set — using an ephemeral secret (sessions will not survive restarts). Set JWT_SECRET in production.'
  );
}

function publicUser(u: User) {
  return { id: u.id, name: u.name, email: u.email, headline: u.headline || '' };
}

function signToken(u: User) {
  return jwt.sign({ userId: u.id, email: u.email }, JWT_SECRET, {
    expiresIn: '30d',
  });
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { userId: string };
    (req as any).userId = payload.userId;
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized' });
  }
}

// Self-healing claim: the first (owner) account claims any unclaimed legacy
// records (userId null) in the JSON file. Runs on signup AND on sign-in —
// after a redeploy the JSON file is re-seeded with userId null, so the owner
// re-claims the records on the next sign-in instead of seeing an empty
// tracker. Later accounts never claim, so they start empty.
async function claimLegacyRecordsIfOwner(user: User): Promise<boolean> {
  const users = await listUsers();
  const isFirst = users.length > 0 && users[0].id === user.id;
  if (!isFirst) return false;
  // Postgres mode: UPDATE ... SET userId WHERE userId IS NULL.
  // JSON mode: the same claim against the file store.
  const claimed = await claimLegacyRecords(user.id);
  return claimed > 0;
}

// Claim for an already-authenticated request (dashboard loads). Unlike the
// sign-in path, the caller's user record may be gone (the store was wiped
// by a redeploy) while their JWT is still valid — findUserById then returns
// undefined and the claim above never runs, so the tracker reads 0 even
// though the rows are seeded. If the store holds no users at all, the
// caller is the owner by elimination: claim the unclaimed legacy rows to
// their token id so the tracker heals without a fresh sign-up.
async function claimForRequest(userId: string): Promise<void> {
  const me = await findUserById(userId);
  if (me) {
    await claimLegacyRecordsIfOwner(me);
    return;
  }
  const users = await listUsers();
  if (users.length === 0) {
    await claimLegacyRecords(userId);
  }
}

app.post('/api/auth/signup', async (req: Request, res: Response) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const headline = String(req.body?.headline || '').trim().slice(0, 120);
  const password = String(req.body?.password || '');
  if (!name) {
    res.status(400).json({ error: 'Name is required' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'A valid email is required' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters' });
    return;
  }
  try {
    if (await findUserByEmail(email)) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user: User = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      email,
      headline,
      passwordHash,
      createdAt: Date.now(),
    };
    await createUser(user);
    const claimedLegacy = await claimLegacyRecordsIfOwner(user);
    res.status(201).json({
      token: signToken(user),
      user: publicUser(user),
      claimedLegacy,
    });
  } catch (err) {
    console.error('[auth] signup failed', err);
    res.status(500).json({ error: 'Account creation failed — please try again' });
  }
});

app.post('/api/auth/signin', async (req: Request, res: Response) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  try {
    const user = await findUserByEmail(email);
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
    // Re-claim legacy records after a redeploy re-seeded the JSON file.
    await claimLegacyRecordsIfOwner(user);
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    console.error('[auth] signin failed', err);
    res.status(500).json({ error: 'Sign-in failed — please try again' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = await findUserById((req as any).userId);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    res.json(publicUser(user));
  } catch (err) {
    console.error('[auth] me failed', err);
    res.status(500).json({ error: 'Unable to load account' });
  }
});

// Everything below is per-account: health + auth above stay public.
app.use('/api', requireAuth);

app.get('/api/export', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const me = await findUserById(userId);
  res.json({
    exportedAt: new Date().toISOString(),
    candidate: me ? me.name : '',
    applications: db.applications,
    referrals: db.referrals,
    assessments: db.assessments,
  });
});

// ==================== 2. STATS & WEEKLY SUMMARY ====================
app.get('/api/stats/summary', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  // Claim unclaimed nightly records here too — the dashboard's KPI cards
  // read this endpoint, and it must heal the same way the list endpoints do.
  await claimForRequest(userId);
  const db = await loadTracker(userId);
  const apps = db.applications.filter((a) => a.userId === userId);
  const refs = db.referrals.filter((r) => r.userId === userId);
  const asmts = db.assessments.filter((s) => s.userId === userId);

  const totalApplications = apps.length;
  const appliedThisWeek = apps.filter(isAppliedThisWeek).length;
  const appliedLastWeek = apps.filter(isAppliedLastWeek).length;
  // Stage counts derive from ALL underlying stage evidence, not only the
  // manually flipped status field (mirrors the client KPI computation).
  const linkedByApp = new Map<string, AssessmentItem[]>();
  asmts.forEach((s) => {
    if (!s.applicationId) return;
    const arr = linkedByApp.get(s.applicationId) || [];
    arr.push(s);
    linkedByApp.set(s.applicationId, arr);
  });
  const hasOpenStage = (a: JobApplication, types: AssessmentType[]) => {
    if (a.nextStepType && types.includes(a.nextStepType) && !a.nextStepDone) {
      return true;
    }
    const linked = linkedByApp.get(a.id) || [];
    return linked.some((s) => types.includes(s.type) && !s.done);
  };
  const hasAnyStage = (a: JobApplication, types: AssessmentType[]) => {
    if (hasOpenStage(a, types)) return true;
    if (a.nextStepDone && a.nextStepType && types.includes(a.nextStepType)) {
      return true;
    }
    if (
      Array.isArray(a.completedSteps) &&
      a.completedSteps.some((s) => types.includes(s.type))
    ) {
      return true;
    }
    const linked = linkedByApp.get(a.id) || [];
    return linked.some((s) => types.includes(s.type));
  };
  const ASSESS_STAGE: AssessmentType[] = ['Assessment', 'Take-home'];
  const inAssessmentCount =
    apps.filter(
      (a) => a.status === 'Assessment' || hasOpenStage(a, ASSESS_STAGE)
    ).length +
    asmts.filter(
      (s) => !s.done && ASSESS_STAGE.includes(s.type) && !s.applicationId
    ).length;
  const interviewsCount =
    apps.filter(
      (a) => a.status === 'Interview' || hasOpenStage(a, ['Interview'])
    ).length +
    asmts.filter(
      (s) => !s.done && s.type === 'Interview' && !s.applicationId
    ).length;
  const offersCount = apps.filter((a) => a.status === 'Offer').length;

  // A reply is any employer response — progressed (Assessment / Interview /
  // Offer, or evidence of one) OR Rejected. The old code counted only the
  // progressed set, so a tracker with 58 rejections and no interviews read
  // 0.0%. responseRate is the responded rate; progressedCount stays separate.
  const responseStats = computeResponseStats(apps, asmts);
  const movedPastAppliedCount = responseStats.progressedCount;
  const responseRate = responseStats.respondedRate;

  // Baseline response rate vs last week (applications applied 7+ days ago)
  const priorWeekApps = apps.filter((a) => getDaysSince(a.dateApplied) >= 7);
  const priorResponseStats = computeResponseStats(priorWeekApps, asmts);
  const lastWeekResponseRate = priorResponseStats.respondedRate;
  const responseRateDelta =
    Math.round((responseRate - lastWeekResponseRate) * 10) / 10;

  // Assessments completed this week (from standalone assessments + app steps)
  // A done item only counts for "this week" when it carries a completion
  // timestamp inside this week — undated done items must not inflate it.
  const standaloneAsmtsDoneThisWeek = asmts.filter(
    (s) =>
      s.done &&
      (s.type === 'Assessment' || s.type === 'Take-home') &&
      !!s.completedAt &&
      isTimestampThisWeek(s.completedAt)
  ).length;

  const appAsmtsDoneThisWeek = apps.filter((appItem) => {
    if (
      appItem.nextStepDone &&
      (appItem.nextStepType === 'Assessment' ||
        appItem.nextStepType === 'Take-home') &&
      !!appItem.nextStepCompletedAt &&
      isTimestampThisWeek(appItem.nextStepCompletedAt)
    ) {
      return true;
    }
    if (
      Array.isArray(appItem.completedSteps) &&
      appItem.completedSteps.some(
        (s) =>
          (s.type === 'Assessment' || s.type === 'Take-home') &&
          isTimestampThisWeek(s.completedAt)
      )
    ) {
      return true;
    }
    return false;
  }).length;

  // Interviews attended this week
  const standaloneInterviewsDoneThisWeek = asmts.filter(
    (s) =>
      s.done &&
      s.type === 'Interview' &&
      !!s.completedAt &&
      isTimestampThisWeek(s.completedAt)
  ).length;

  const appInterviewsThisWeek = apps.filter((appItem) => {
    if (
      appItem.nextStepDone &&
      appItem.nextStepType === 'Interview' &&
      !!appItem.nextStepCompletedAt &&
      isTimestampThisWeek(appItem.nextStepCompletedAt)
    ) {
      return true;
    }
    if (
      Array.isArray(appItem.completedSteps) &&
      appItem.completedSteps.some(
        (s) => s.type === 'Interview' && isTimestampThisWeek(s.completedAt)
      )
    ) {
      return true;
    }
    return false;
  }).length;

  const followUpRadarCount = apps.filter(
    (a) => a.status === 'Applied' && getDaysSince(a.dateApplied) >= 7
  ).length;

  const referralNudgeDueCount = refs.filter(
    (r) => r.stage !== 'Closed' && r.stage !== 'HR Contacted' && getDaysSince(r.dateLastContact) >= 3
  ).length;

  res.json({
    totalApplications,
    appliedThisWeek,
    appliedLastWeek,
    inAssessmentCount,
    interviewsCount,
    offersCount,
    movedPastAppliedCount,
    respondedCount: responseStats.respondedCount,
    progressedCount: responseStats.progressedCount,
    rejectedCount: responseStats.rejectedCount,
    responseRate,
    lastWeekResponseRate,
    responseRateDelta,
    weeklySummary: {
      applicationsAdded: appliedThisWeek,
      applicationsAddedLastWeek: appliedLastWeek,
      assessmentsCompleted: standaloneAsmtsDoneThisWeek + appAsmtsDoneThisWeek,
      interviewsAttended: standaloneInterviewsDoneThisWeek + appInterviewsThisWeek,
      responseRate,
      lastWeekResponseRate,
      responseRateDelta,
      weekStart: getLocalDateString(6),
      weekEnd: getLocalDateString(0),
    },
    followUpRadarCount,
    referralNudgeDueCount,
  });
});

// ==================== 3. APPLICATIONS CRUD ====================
app.get('/api/applications', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  // Claim any unclaimed nightly records so the daily refresh shows up
  // without the owner having to sign out and back in.
  await claimForRequest(userId);
  const db = await loadTracker(userId);
  const { search, status, platform, workType, dateFrom, dateTo, sort } = req.query;

  let list = db.applications.filter((a) => a.userId === userId);

  if (status && status !== 'ALL') {
    if (status === 'FOLLOWUP') {
      list = list.filter(
        (a) => a.status === 'Applied' && getDaysSince(a.dateApplied) >= 7
      );
    } else {
      list = list.filter((a) => a.status === status);
    }
  }

  if (platform && platform !== 'ALL') {
    list = list.filter((a) => a.platform === platform || a.source === platform);
  }

  if (workType && workType !== 'ALL') {
    list = list.filter((a) => a.workType === workType);
  }

  if (dateFrom && typeof dateFrom === 'string') {
    const fromMs = parseLocalDateMidnight(dateFrom);
    if (fromMs !== null) {
      list = list.filter((a) => {
        const ms = parseLocalDateMidnight(a.dateApplied);
        return ms !== null && ms >= fromMs;
      });
    }
  }

  if (dateTo && typeof dateTo === 'string') {
    const toMs = parseLocalDateMidnight(dateTo);
    if (toMs !== null) {
      list = list.filter((a) => {
        const ms = parseLocalDateMidnight(a.dateApplied);
        return ms !== null && ms <= toMs;
      });
    }
  }

  if (search && typeof search === 'string' && search.trim() !== '') {
    const q = search.trim().toLowerCase();
    list = list.filter((a) =>
      [
        a.company,
        a.role,
        a.location,
        a.platform,
        a.workType,
        a.salary,
        a.notes,
        a.prepNotes,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }

  list.sort((a, b) => {
    if (sort === 'company') {
      return a.company.localeCompare(b.company);
    }
    const msA = parseLocalDateMidnight(a.dateApplied) || 0;
    const msB = parseLocalDateMidnight(b.dateApplied) || 0;
    if (sort === 'oldest') {
      return msA !== msB ? msA - msB : a.createdAt - b.createdAt;
    }
    return msB !== msA ? msB - msA : b.createdAt - a.createdAt;
  });

  res.json(list);
});

app.post('/api/applications', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const created = normalizeApplication({ ...(req.body || {}), userId }, db.applications.length);
  db.applications.unshift(created);
  await saveTracker(userId, db);
  res.status(201).json(created);
});

app.put('/api/applications/:id', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const idx = db.applications.findIndex((a) => a.id === req.params.id && a.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Application not found' });
    return;
  }
  const prev = db.applications[idx];
  const merged = normalizeApplication(
    { ...prev, ...req.body, id: prev.id, createdAt: prev.createdAt, userId: prev.userId },
    idx
  );
  if (merged.nextStepDone && !prev.nextStepDone && merged.nextStepType) {
    merged.nextStepCompletedAt = Date.now();
    merged.completedSteps = [
      ...(prev.completedSteps || []),
      { type: merged.nextStepType, completedAt: Date.now() },
    ];
  }
  db.applications[idx] = merged;
  await saveTracker(userId, db);
  res.json(merged);
});

app.patch('/api/applications/:id/status', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const idx = db.applications.findIndex((a) => a.id === req.params.id && a.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Application not found' });
    return;
  }
  const prev = db.applications[idx];
  const newStatus = req.body?.status;
  const updated = normalizeApplication({ ...prev, status: newStatus }, idx);
  if (updated.status === 'Interview' && prev.status === 'Assessment') {
    updated.completedSteps = [
      ...(prev.completedSteps || []),
      { type: 'Assessment', completedAt: Date.now() },
    ];
  } else if (updated.status === 'Offer' && prev.status === 'Interview') {
    updated.completedSteps = [
      ...(prev.completedSteps || []),
      { type: 'Interview', completedAt: Date.now() },
    ];
  }
  db.applications[idx] = updated;
  await saveTracker(userId, db);
  res.json(updated);
});

app.delete('/api/applications/:id', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const idx = db.applications.findIndex((a) => a.id === req.params.id && a.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Application not found' });
    return;
  }
  const [removed] = db.applications.splice(idx, 1);
  await saveTracker(userId, db);
  res.json({ deleted: removed });
});

// ==================== 4. REFERRALS CRUD ====================
app.get('/api/referrals', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  // Claim any unclaimed nightly records so the daily refresh shows up
  // without the owner having to sign out and back in.
  await claimForRequest(userId);
  const db = await loadTracker(userId);
  res.json(db.referrals.filter((r) => r.userId === userId));
});

app.post('/api/referrals', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const created = normalizeReferral({ ...(req.body || {}), userId }, db.referrals.length);
  db.referrals.unshift(created);
  await saveTracker(userId, db);
  res.status(201).json(created);
});

app.put('/api/referrals/:id', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const idx = db.referrals.findIndex((r) => r.id === req.params.id && r.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Referral contact not found' });
    return;
  }
  const prev = db.referrals[idx];
  const updated = normalizeReferral(
    { ...prev, ...req.body, id: prev.id, createdAt: prev.createdAt },
    idx
  );
  db.referrals[idx] = updated;
  await saveTracker(userId, db);
  res.json(updated);
});

app.patch('/api/referrals/:id/stage', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const idx = db.referrals.findIndex((r) => r.id === req.params.id && r.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Referral contact not found' });
    return;
  }
  const prev = db.referrals[idx];
  const newStage = req.body?.stage || req.body?.status;
  const dateLastContact = req.body?.dateLastContact || prev.dateLastContact;
  const updated = normalizeReferral(
    { ...prev, stage: newStage, status: newStage, dateLastContact },
    idx
  );
  db.referrals[idx] = updated;
  await saveTracker(userId, db);
  res.json(updated);
});

app.delete('/api/referrals/:id', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const idx = db.referrals.findIndex((r) => r.id === req.params.id && r.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Referral contact not found' });
    return;
  }
  const [removed] = db.referrals.splice(idx, 1);
  await saveTracker(userId, db);
  res.json({ deleted: removed });
});

// ==================== 5. ASSESSMENTS / DEADLINES CRUD ====================
app.get('/api/assessments', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  // Claim any unclaimed nightly records so the daily refresh shows up
  // without the owner having to sign out and back in.
  await claimForRequest(userId);
  const db = await loadTracker(userId);
  res.json(db.assessments.filter((s) => s.userId === userId));
});

// ==================== WALK-INS (shared list, not per-user) ====================
// Walk-in drives found by scanning the freshers-job RSS feeds. The list is not
// a stored file: it is rebuilt from the feeds on refresh (POST
// /api/walkins/refresh) and kept in memory, including drives seen on earlier
// refreshes that are still upcoming. GET /api/walkins serves that in-memory
// list, falling back to the curated server/data/walkins.json (committed to the
// repo) when this process has not refreshed yet. Filters live in walkins.ts.
app.get('/api/walkins', (_req: Request, res: Response) => {
  const stored = getStoredWalkins();
  res.json(stored.length > 0 ? stored : readCuratedWalkinsFile());
});

// POST /api/walkins/refresh — live search: fetches all the walk-in RSS feeds at
// once and returns the drives, merged with the still-upcoming drives from
// earlier refreshes. Best-effort: a feed that does not respond is skipped and
// reported, never fails the whole refresh. Cached for 30 minutes; ?force=true
// bypasses the cache and is rate-limited, because it costs eleven outbound
// fetches.
app.post('/api/walkins/refresh', async (req: Request, res: Response) => {
  const force = String(req.query.force ?? '') === 'true';
  const userId = (req as any).userId as string;
  if (force) {
    const allowed = checkForceAllowed(userId);
    if (!allowed.ok) {
      res.status(429).json({
        error: 'Too many refreshes — the walk-in feeds are checked at most once a minute.',
        retryAfterSec: allowed.retryAfterSec,
        scope: allowed.reason,
      });
      return;
    }
    noteForceRefresh(userId);
  }
  try {
    const payload = await refreshWalkinsLive(force);
    res.json(payload);
  } catch (err) {
    console.error('[walkins] refresh failed', err);
    res.status(500).json({ error: 'Walk-in search failed — try again in a minute.' });
  }
});

// ==================== COMPANY DIRECTORY & NEAR-ME SCAN ====================
// The client downloads the company list for its city (GET /directory), then
// asks for a scan of every company in that list (POST /scan) and polls the job
// (GET /scan/:jobId) so companies appear as each one is checked. The scan
// looks for a live ATS board for each company - stored token, or one
// discovered on the spot - and attaches recent walk-in feed mentions.

app.get('/api/companies/cities', (_req: Request, res: Response) => {
  res.json({ cities: listCities() });
});

// Resolve the city from ?city= or ?lat=&lng=, then return that city's whole
// company directory. This is the "download the company DB for my city" call.
app.get('/api/companies/directory', async (req: Request, res: Response) => {
  const cityQ = String(req.query.city ?? '').trim();
  let resolvedCity = cityQ;
  let lat: number | null = null;
  let lng: number | null = null;
  if (!resolvedCity) {
    lat = parseFloat(String(req.query.lat ?? ''));
    lng = parseFloat(String(req.query.lng ?? ''));
    if (isNaN(lat) || isNaN(lng)) {
      res.status(400).json({ error: 'city, or both lat and lng, are required' });
      return;
    }
    resolvedCity = await cityFromCoords(lat, lng);
  }
  const slug = resolveCitySlug(resolvedCity);
  if (!slug) {
    res.json({ resolvedCity, city: null, count: 0, companies: [], available: listCities() });
    return;
  }
  const dir = loadCityDirectory(slug);
  if (!dir) {
    res.status(404).json({ error: 'No company directory for that city yet', available: listCities() });
    return;
  }
  res.json({
    resolvedCity: resolvedCity || dir.city,
    slug: dir.slug,
    city: dir.city,
    count: dir.companies.length,
    updatedAt: dir.updatedAt,
    lat,
    lng,
    companies: dir.companies,
    available: listCities(),
  });
});

// Start (or reuse) a scan of every company in the resolved city.
app.post('/api/companies/scan', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const body = req.body || {};
  let cityName = String(body.city ?? '').trim();
  const lat = body.lat != null ? Number(body.lat) : null;
  const lng = body.lng != null ? Number(body.lng) : null;
  if (!cityName && lat != null && lng != null && !isNaN(lat) && !isNaN(lng)) {
    cityName = await cityFromCoords(lat, lng);
  }
  const slug = resolveCitySlug(cityName);
  if (!slug) {
    res.status(400).json({
      error: 'City not recognised — no company directory for it yet.',
      resolvedCity: cityName,
      available: listCities(),
    });
    return;
  }
  const dir = loadCityDirectory(slug);
  if (!dir) {
    res.status(404).json({ error: 'No company directory for that city yet', available: listCities() });
    return;
  }
  // A scan that is still running, or finished in the last 15 seconds, is
  // reused instead of probing every board again.
  const existing = findRecentJob(userId, slug);
  if (existing) {
    res.json({ jobId: existing.id, reused: true, city: existing.city, total: existing.total, status: existing.status });
    return;
  }
  const job = startScan({
    userId,
    directory: dir,
    userCity: dir.city,
    lat: lat != null && !isNaN(lat) ? lat : null,
    lng: lng != null && !isNaN(lng) ? lng : null,
  });
  res.status(202).json({ jobId: job.id, reused: false, city: job.city, total: job.total, status: job.status });
});

// Progress and results of a scan: poll this while the job runs.
app.get('/api/companies/scan/:jobId', (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const job = getJob(req.params.jobId);
  if (!job || job.userId !== userId) {
    res.status(404).json({ error: 'Scan not found' });
    return;
  }
  res.json({
    jobId: job.id,
    city: job.city,
    citySlug: job.citySlug,
    directoryCount: job.directoryCount,
    total: job.total,
    scanned: job.scanned,
    status: job.status,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    feeds: job.feeds,
    summary: scanSummary(job),
    results: job.results,
  });
});

app.post('/api/assessments', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const created = normalizeAssessment({ ...(req.body || {}), userId }, db.assessments.length);
  db.assessments.unshift(created);
  await saveTracker(userId, db);
  res.status(201).json(created);
});

app.put('/api/assessments/:id', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const idx = db.assessments.findIndex((s) => s.id === req.params.id && s.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Assessment not found' });
    return;
  }
  const prev = db.assessments[idx];
  const updated = normalizeAssessment(
    { ...prev, ...req.body, id: prev.id, createdAt: prev.createdAt },
    idx
  );
  if (updated.done && !prev.done) {
    updated.completedAt = Date.now();
  } else if (!updated.done) {
    updated.completedAt = null;
  }
  db.assessments[idx] = updated;
  await saveTracker(userId, db);
  res.json(updated);
});

app.patch('/api/assessments/:id/done', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const idx = db.assessments.findIndex((s) => s.id === req.params.id && s.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Assessment not found' });
    return;
  }
  const prev = db.assessments[idx];
  const done =
    req.body?.done !== undefined ? Boolean(req.body.done) : !prev.done;
  const updated = normalizeAssessment(
    {
      ...prev,
      done,
      completedAt: done ? Date.now() : null,
    },
    idx
  );
  db.assessments[idx] = updated;
  await saveTracker(userId, db);
  res.json(updated);
});

app.delete('/api/assessments/:id', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const idx = db.assessments.findIndex((s) => s.id === req.params.id && s.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Assessment not found' });
    return;
  }
  const [removed] = db.assessments.splice(idx, 1);
  await saveTracker(userId, db);
  res.json({ deleted: removed });
});

// ==================== 6. BULK IMPORT / SEED ENDPOINT ====================
app.post('/api/import', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const db = await loadTracker(userId);
  const body = req.body;

  const incomingApps: any[] = Array.isArray(body)
    ? body
    : Array.isArray(body?.applications)
    ? body.applications
    : [];

  const incomingReferrals: any[] = Array.isArray(body?.referrals)
    ? body.referrals
    : [];

  const incomingAssessments: any[] = Array.isArray(body?.assessments)
    ? body.assessments
    : [];

  if (
    !Array.isArray(body) &&
    !Array.isArray(body?.applications) &&
    !Array.isArray(body?.referrals) &&
    !Array.isArray(body?.assessments)
  ) {
    res.status(400).json({
      error:
        'Invalid JSON payload. Expected an array of applications or an object with { applications, referrals, assessments }.',
    });
    return;
  }

  // 1. Merge Applications (same company + role + dateApplied = duplicate)
  const existingAppKeys = new Set(
    db.applications.filter((a) => a.userId === userId).map((a) => getApplicationDuplicateKey(a))
  );
  let applicationsAdded = 0;
  let applicationsSkippedDuplicates = 0;

  incomingApps.forEach((rawApp, i) => {
    if (!rawApp || typeof rawApp !== 'object') return;
    const norm = normalizeApplication({ ...rawApp, userId }, i);
    const key = getApplicationDuplicateKey(norm);
    if (existingAppKeys.has(key)) {
      applicationsSkippedDuplicates += 1;
    } else {
      existingAppKeys.add(key);
      db.applications.unshift(norm);
      applicationsAdded += 1;
    }
  });

  // 2. Merge Referrals (same name + company + role = duplicate)
  const existingRefKeys = new Set(
    db.referrals.filter((r) => r.userId === userId).map((r) => getReferralDuplicateKey(r))
  );
  let referralsAdded = 0;
  let referralsSkippedDuplicates = 0;

  incomingReferrals.forEach((rawRef, i) => {
    if (!rawRef || typeof rawRef !== 'object') return;
    const norm = normalizeReferral({ ...rawRef, userId }, i);
    const key = getReferralDuplicateKey(norm);
    if (existingRefKeys.has(key)) {
      referralsSkippedDuplicates += 1;
    } else {
      existingRefKeys.add(key);
      db.referrals.unshift(norm);
      referralsAdded += 1;
    }
  });

  // 3. Merge Assessments (same title + company + deadline = duplicate)
  const existingAsmtKeys = new Set(
    db.assessments.filter((s) => s.userId === userId).map((s) => getAssessmentDuplicateKey(s))
  );
  let assessmentsAdded = 0;
  let assessmentsSkippedDuplicates = 0;

  incomingAssessments.forEach((rawAsmt, i) => {
    if (!rawAsmt || typeof rawAsmt !== 'object') return;
    const norm = normalizeAssessment({ ...rawAsmt, userId }, i);
    const key = getAssessmentDuplicateKey(norm);
    if (existingAsmtKeys.has(key)) {
      assessmentsSkippedDuplicates += 1;
    } else {
      existingAsmtKeys.add(key);
      db.assessments.unshift(norm);
      assessmentsAdded += 1;
    }
  });

  await saveTracker(userId, db);

  const report: ImportReport = {
    applicationsAdded,
    applicationsSkippedDuplicates,
    referralsAdded,
    referralsSkippedDuplicates,
    assessmentsAdded,
    assessmentsSkippedDuplicates,
    message: `Import complete: ${applicationsAdded} application(s) added (${applicationsSkippedDuplicates} duplicate(s) skipped), ${referralsAdded} referral(s) added, ${assessmentsAdded} assessment(s) added.`,
  };

  res.json({
    report,
    applications: db.applications.filter((a) => a.userId === userId),
    referrals: db.referrals.filter((r) => r.userId === userId),
    assessments: db.assessments.filter((s) => s.userId === userId),
  });
});

// Production: serve the built React client from the same origin so the
// relative '/api' calls work on a single host (e.g. Render). API routes
// above take precedence; unknown /api paths 404 as JSON, everything else
// falls back to the SPA entry point.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
app.use(express.static(clientDist));
app.get('*', (req: Request, res: Response) => {
  if (req.path.startsWith('/api')) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  res.sendFile(path.join(clientDist, 'index.html'));
});

// Seed the Postgres tracker tables from the committed db.json on startup
// (no-op in JSON mode, and a no-op in Postgres mode when the file is
// unchanged since the last sync). A sync failure must not prevent the
// server from starting — the JSON fallback still serves.
syncFromJson()
  .then((r) => {
    if (r.synced) console.log(`[tracker] synced ${r.upserted} rows from db.json into Postgres`);
  })
  .catch((err) => console.error('[tracker] syncFromJson failed (continuing)', err))
  .finally(() => {
    // Expired-assessment cleanup: remove dead assessments (deadline passed,
    // never done) on startup and once a day, so the tracker stays current.
    deleteExpiredAssessments().catch((err) =>
      console.error('[tracker] expired-assessment cleanup failed (continuing)', err)
    );
    setInterval(
      () =>
        deleteExpiredAssessments().catch((err) =>
          console.error('[tracker] daily expired-assessment cleanup failed', err)
        ),
      24 * 60 * 60 * 1000
    );
    app.listen(PORT, () => {
      console.log(`JobRadar REST API listening on http://localhost:${PORT}`);
    });
  });
