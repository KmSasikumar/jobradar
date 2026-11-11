import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import {
  getApplicationDuplicateKey,
  getAssessmentDuplicateKey,
  getLocalDateString,
  getReferralDuplicateKey,
  normalizeApplication,
  normalizeAssessment,
  normalizeReferral,
  readDb,
  writeDb,
} from './db';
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
  const db = readDb();
  const hasUnclaimed =
    db.applications.some((a) => !a.userId) ||
    db.referrals.some((r) => !r.userId) ||
    db.assessments.some((s) => !s.userId);
  if (!hasUnclaimed) return false;
  for (const a of db.applications) if (!a.userId) a.userId = user.id;
  for (const r of db.referrals) if (!r.userId) r.userId = user.id;
  for (const s of db.assessments) if (!s.userId) s.userId = user.id;
  writeDb(db);
  return true;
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

app.get('/api/export', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
  const me = db.users.find((u) => u.id === userId);
  res.json({
    exportedAt: new Date().toISOString(),
    candidate: me ? me.name : '',
    applications: db.applications.filter((a) => a.userId === userId),
    referrals: db.referrals.filter((r) => r.userId === userId),
    assessments: db.assessments.filter((s) => s.userId === userId),
  });
});

// ==================== 2. STATS & WEEKLY SUMMARY ====================
app.get('/api/stats/summary', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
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

  const isProgressed = (a: JobApplication) =>
    a.status === 'Assessment' ||
    a.status === 'Interview' ||
    a.status === 'Offer' ||
    hasAnyStage(a, ['Assessment', 'Take-home', 'Interview']);

  const movedPastAppliedCount = apps.filter(isProgressed).length;
  const responseRate =
    totalApplications > 0
      ? Math.round((movedPastAppliedCount / totalApplications) * 1000) / 10
      : 0;

  // Baseline response rate vs last week (applications applied 7+ days ago)
  const priorWeekApps = apps.filter((a) => getDaysSince(a.dateApplied) >= 7);
  const priorProgressed = priorWeekApps.filter(isProgressed).length;
  const lastWeekResponseRate =
    priorWeekApps.length > 0
      ? Math.round((priorProgressed / priorWeekApps.length) * 1000) / 10
      : 0;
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
  const me = await findUserById(userId);
  if (me) await claimLegacyRecordsIfOwner(me);
  const db = readDb();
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

app.post('/api/applications', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
  const created = normalizeApplication({ ...(req.body || {}), userId }, db.applications.length);
  db.applications.unshift(created);
  writeDb(db);
  res.status(201).json(created);
});

app.put('/api/applications/:id', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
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
  writeDb(db);
  res.json(merged);
});

app.patch('/api/applications/:id/status', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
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
  writeDb(db);
  res.json(updated);
});

app.delete('/api/applications/:id', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
  const idx = db.applications.findIndex((a) => a.id === req.params.id && a.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Application not found' });
    return;
  }
  const [removed] = db.applications.splice(idx, 1);
  writeDb(db);
  res.json({ deleted: removed });
});

// ==================== 4. REFERRALS CRUD ====================
app.get('/api/referrals', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  // Claim any unclaimed nightly records so the daily refresh shows up
  // without the owner having to sign out and back in.
  const me = await findUserById(userId);
  if (me) await claimLegacyRecordsIfOwner(me);
  const db = readDb();
  res.json(db.referrals.filter((r) => r.userId === userId));
});

app.post('/api/referrals', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
  const created = normalizeReferral({ ...(req.body || {}), userId }, db.referrals.length);
  db.referrals.unshift(created);
  writeDb(db);
  res.status(201).json(created);
});

app.put('/api/referrals/:id', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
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
  writeDb(db);
  res.json(updated);
});

app.patch('/api/referrals/:id/stage', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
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
  writeDb(db);
  res.json(updated);
});

app.delete('/api/referrals/:id', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
  const idx = db.referrals.findIndex((r) => r.id === req.params.id && r.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Referral contact not found' });
    return;
  }
  const [removed] = db.referrals.splice(idx, 1);
  writeDb(db);
  res.json({ deleted: removed });
});

// ==================== 5. ASSESSMENTS / DEADLINES CRUD ====================
app.get('/api/assessments', async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  // Claim any unclaimed nightly records so the daily refresh shows up
  // without the owner having to sign out and back in.
  const me = await findUserById(userId);
  if (me) await claimLegacyRecordsIfOwner(me);
  const db = readDb();
  res.json(db.assessments.filter((s) => s.userId === userId));
});

// ==================== WALK-INS (shared list, not per-user) ====================
// Walk-in drives found by the engines going through companies. Served from
// server/data/walkins.json (committed to the repo, refreshed from the ledger).
// Returns [] if the file is missing or unreadable — never an error.
app.get('/api/walkins', (_req: Request, res: Response) => {
  try {
    const file = path.join(__dirname, '..', 'data', 'walkins.json');
    const raw = fs.readFileSync(file, 'utf8');
    const list = JSON.parse(raw);
    res.json(Array.isArray(list) ? list : []);
  } catch {
    res.json([]);
  }
});

// ==================== WALK-INS LIVE SEARCH (reload button) ====================
// POST /api/walkins/refresh — live search: fetches the walk-in / hiring-drive
// RSS feeds (the Phase 1 Feed Radar idea) every time the user taps Reload in
// the app, and returns fresh walk-in posts. Best-effort: a feed that does not
// respond is skipped and logged, never fails the whole refresh. Results are
// NOT written to walkins.json (Render has no disk and cannot push to GitHub);
// the nightly refresh owns the persisted list. Live results are returned to
// the client to display immediately.
type FeedDef = { name: string; url: string };
const WALKIN_FEEDS: FeedDef[] = [
  { name: 'FreshersNow', url: 'https://www.freshersnow.com/feed/' },
  { name: 'FreshersIndia', url: 'https://freshersindia.in/feed/' },
  { name: 'FreshersVoice', url: 'https://www.freshersvoice.com/feed/' },
  { name: 'Job4Freshers', url: 'https://job4freshers.co.in/feed/' },
  { name: 'ThePowerHunt', url: 'https://thepowerhunt.in/feed/' },
  { name: 'JobsCoupe', url: 'https://www.jobscoupe.com/feed/' },
  { name: 'FrontlinesMedia', url: 'https://frontlinesmedia.in/feed/' },
  { name: 'PDTVJobs', url: 'https://pdtvjobs.com/feed/' },
  { name: 'FreshersHunt', url: 'https://freshershunt.in/feed/' },
  { name: 'FreshersCamp', url: 'https://www.fresherscamp.com/feed/' },
  { name: 'Apuzz', url: 'https://www.apuzz.com/feed/' },
];

const WALKIN_RE = /walk[\s-]?in/i;
const OUT_RE = /\b(bpo|voice|call\s*cent(re|er)|support executive|helpdesk|help\s*desk|telecaller|non[\s-]?voice|kpo|sales executive)\b/i;
// IT roles that count as a software/QA/AI walk-in. A bare "engineer" is NOT
// enough (Site Engineer, Civil Engineer are not software roles).
const IT_ROLE_RE = /software|salesforce|full[\s-]?stack|backend|front[\s-]?end|\bqa\b|tester|testing|python|java\b|react|node\.?js|django|angular|vue|\bai\b|machine learning|\bml\b|data scientist|data engineer|devops|web developer|mobile developer|android|ios|flutter|mern|mean|\bsde\b|programmer|coder|developer/i;
// Openings filter for ATS jobs: the title must name a technical IC role
// (Developer / Engineer / QA / Data / DevOps / SDE / Programmer). A bare
// tech buzzword is not enough — "AI Builder (Senior Product Designer)" is
// a design role, not a software opening, even though it contains "AI".
const OPENING_ROLE_RE = /developer|software engineer|\bsde\b|qa engineer|test engineer|data engineer|data scientist|devops|backend|frontend|full[\s-]?stack|mobile developer|android developer|ios developer|web developer|ai engineer|ml engineer|python|java\b|react|node\.?js|django|programmer/i;
// Non-IT roles that must be rejected even if the post body mentions software
// somewhere (e.g. "AR Caller" posts that mention billing software).
const NON_IT_ROLE_RE = /\bar caller\b|medical coder|medical billing|marketing executive|marketing manager|sales representative|sales manager|business developer|property developer|real estate|customer service|customer support|site engineer|civil engineer|mechanical engineer|electrical engineer|pharmacist|nurse|accountant|hr executive|recruiter|content writer|graphic designer|telecaller|field executive|delivery executive|driver|security guard|housekeeping/i;
const CITIES = ['Bengaluru', 'Bangalore', 'Chennai', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi', 'Noida', 'Gurugram', 'Gurgaon', 'Kolkata', 'Visakhapatnam', 'Vizag', 'Kochi', 'Cochin', 'Coimbatore', 'Mysuru', 'Mysore', 'Thiruvananthapuram', 'Trivandrum', 'Jaipur', 'Indore', 'Nagpur', 'Ahmedabad', 'Lucknow', 'Bhubaneswar'];
const MONTHS: Record<string, number> = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11, jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };

function stripCdata(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
}
function tagText(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? stripCdata(m[1]) : '';
}
function parseRssItems(xml: string): Array<{ title: string; link: string; pubDate: string; desc: string }> {
  const items: Array<{ title: string; link: string; pubDate: string; desc: string }> = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  for (const b of blocks) {
    const title = tagText(b, 'title');
    const link = tagText(b, 'link');
    if (!title || !link) continue;
    items.push({ title, link, pubDate: tagText(b, 'pubDate'), desc: tagText(b, 'description') });
  }
  return items;
}
function extractCity(text: string): string {
  for (const c of CITIES) {
    if (new RegExp(`\\b${c}\\b`, 'i').test(text)) return c === 'Bangalore' ? 'Bengaluru' : c === 'Cochin' ? 'Kochi' : c === 'Vizag' ? 'Visakhapatnam' : c === 'Gurgaon' ? 'Gurugram' : c;
  }
  return '';
}
function extractDate(text: string, pubDate: string): { date: string; explicit: boolean } {
  // "4-7 November 2026", "4th-7th November 2026", "7 November 2026",
  // "November 4-7, 2026" — take the first day.
  const rangeDayFirst = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|to)\s*\d{1,2}(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/)
    || text.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/);
  const rangeMonthFirst = text.match(/([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|to)\s*\d{1,2}(?:st|nd|rd|th)?,?\s+(\d{4})/)
    || text.match(/([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  let y = 0, m = -1, d = 0;
  if (rangeDayFirst) {
    m = MONTHS[rangeDayFirst[2].toLowerCase()] ?? -1;
    d = parseInt(rangeDayFirst[1], 10);
    y = parseInt(rangeDayFirst[3], 10);
  } else if (rangeMonthFirst) {
    m = MONTHS[rangeMonthFirst[1].toLowerCase()] ?? -1;
    d = parseInt(rangeMonthFirst[2], 10);
    y = parseInt(rangeMonthFirst[3], 10);
  }
  if (m >= 0 && d > 0 && y > 0) {
    const dt = new Date(Date.UTC(y, m, d));
    if (!isNaN(dt.getTime())) return { date: dt.toISOString().slice(0, 10), explicit: true };
  }
  const pd = pubDate ? new Date(pubDate) : null;
  if (pd && !isNaN(pd.getTime())) return { date: pd.toISOString().slice(0, 10), explicit: false };
  return { date: new Date().toISOString().slice(0, 10), explicit: false };
}
const ROLE_KEYWORDS = ['Software Developer', 'Full Stack Developer', 'Full-Stack Developer', 'Backend Developer', 'Frontend Developer', 'Front-End Developer', 'Back-End Developer', 'QA Tester', 'QA Engineer', 'Software Tester', 'Test Engineer', 'Python Developer', 'Java Developer', 'React Developer', 'AI Engineer', 'ML Engineer', 'Data Engineer', 'Data Scientist', 'DevOps Engineer', 'Software Engineer', 'Web Developer', 'Mobile Developer', 'Android Developer'];
function extractRole(text: string): string {
  for (const rk of ROLE_KEYWORDS) {
    if (new RegExp(rk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(text)) return rk;
  }
  return '';
}
async function fetchFeedText(url: string): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

// Cache for the live walk-ins search (RSS feeds, all over India) so the
// Walk-ins view can show every available drive on open without re-fetching
// 11 feeds each time. TTL 30 min. Reload forces a fresh fetch (?force=true).
// In-memory only — a server restart clears it and the next open re-fetches.
let walkinsLiveCache: { at: number; payload: any } | null = null;
const WALKINS_CACHE_TTL_MS = 30 * 60 * 1000;

app.post('/api/walkins/refresh', async (req: Request, res: Response) => {
  const force = String(req.query.force ?? '') === 'true';
  if (!force && walkinsLiveCache && Date.now() - walkinsLiveCache.at < WALKINS_CACHE_TTL_MS) {
    res.json(walkinsLiveCache.payload);
    return;
  }
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  const results: any[] = [];
  const failed: Array<{ feed: string; error: string }> = [];
  let okFeeds = 0;
  const seen = new Set<string>();

  // Fetch all feeds IN PARALLEL (each already has a 12s abort): the old
  // sequential loop took up to 12s x 11 feeds ≈ 2 minutes before answering,
  // so the client's Reload spinner could run for minutes. Results are still
  // processed in feed order below, so dedupe behaviour is unchanged.
  const fetchedFeeds = await Promise.all(
    WALKIN_FEEDS.map((feed) =>
      fetchFeedText(feed.url)
        .then((xml) => ({ feed, ok: true as const, xml }))
        .catch((e: any) => ({ feed, ok: false as const, error: e?.message || String(e) }))
    )
  );
  for (const entry of fetchedFeeds) {
    if (!entry.ok) {
      failed.push({ feed: entry.feed.name, error: entry.error });
      continue;
    }
    const feed = entry.feed;
    const xml = entry.xml;
    okFeeds++;
    let items: Array<{ title: string; link: string; pubDate: string; desc: string }> = [];
    try {
      items = parseRssItems(xml);
    } catch {
      continue;
    }
    for (const it of items) {
      if (!WALKIN_RE.test(it.title)) continue;
      if (OUT_RE.test(it.title)) continue; // BPO/voice/support — out of domain
      // Must be an IT/software walk-in, judged by the ROLE in the title.
      // A non-IT role in the title is rejected even if the body mentions
      // software somewhere (e.g. "AR Caller" posts that mention billing
      // software). A title with no clear role falls back to the body, but
      // only for a specific IT role — a bare "engineer" is not enough.
      if (NON_IT_ROLE_RE.test(it.title)) continue;
      const isRoundup = /walk[\s-]?in jobs|walk[\s-]?in drives|\d+\s+walk/i.test(it.title) && /\b(mumbai|pune|delhi|noida|gurugram|bengaluru|hyderabad|chennai)\b/i.test(it.title) && !/solutions|technologies|systems|labs|infotech/i.test(it.title.split('|')[0]);
      // Must be an IT/software walk-in, judged by the ROLE in the title.
      // A non-IT role in the title is rejected even if the body mentions
      // software somewhere (e.g. "AR Caller" posts that mention billing
      // software). A title with no clear role falls back to the body, but
      // only for a specific IT role — a bare "engineer" is not enough.
      // Roundups are aggregate posts (many walk-ins inside) — keep them so
      // the user can open the post; the individual roles are inside.
      if (!isRoundup && !IT_ROLE_RE.test(it.title) && !IT_ROLE_RE.test(it.desc)) continue;
      const pub = it.pubDate ? new Date(it.pubDate) : null;
      if (pub && !isNaN(pub.getTime()) && pub < sevenDaysAgo) continue; // stale post
      const key = it.link || it.title;
      if (seen.has(key)) continue;
      seen.add(key);
      const city = extractCity(it.title);
      const { date, explicit } = extractDate(it.title, it.pubDate);
      // Drop only when the post states an explicit walk-in date that has
      // already passed. A post with no explicit date is kept (it is fresh —
      // published within the last 7 days — so the drive is likely upcoming).
      if (explicit && date < now.toISOString().slice(0, 10)) continue;
      const role = extractRole(it.title) || extractRole(it.desc);
      results.push({
        company: isRoundup ? 'Multiple employers' : (it.title.split(/walk[\s-]?in/i)[0].trim().replace(/[-|:,]+$/g, '').trim() || feed.name),
        role: isRoundup ? 'Walk-in drives (roundup — open the post for individual drives)' : (role || 'Walk-in drive'),
        city,
        date,
        time: '',
        venue: '',
        eligibility: '',
        mustBring: '',
        source: `${feed.name} (RSS, live search)`,
        notes: it.title,
        url: it.link,
        live: true,
      });
    }
  }

  // Soonest first; Bengaluru first within the same date.
  results.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.city === 'Bengaluru' ? 0 : 1) - (b.city === 'Bengaluru' ? 0 : 1)));
  const payload = {
    refreshedAt: now.toISOString(),
    feedsChecked: WALKIN_FEEDS.length,
    feedsOk: okFeeds,
    feedsFailed: failed,
    count: results.length,
    results: results.slice(0, 50),
  };
  walkinsLiveCache = { at: Date.now(), payload };
  res.json(payload);
});

// ==================== COMPANIES NEAR ME ====================
// GET /api/companies/near?lat=..&lng=..&radiusKm=..
// Location-based company search: reverse-geocodes the user's coordinates to
// a city, then checks every company in server/data/companies.json for
// openings — via its ATS board (Greenhouse/Lever/Ashby/SmartRecruiters
// public APIs, no key) and via recent walk-in-feed mentions — and returns
// nearby companies first (with openings at the top) and the rest below.
// Companies whose office location is unknown are listed last, with a
// careers link to check manually.
type CompanyDir = { name: string; website: string; ats: string | null; atsToken: string | null; city: string; lat: number | null; lon: number | null; careersUrl?: string };
function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function atsJobsUrl(ats: string, token: string): string {
  if (ats === 'greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${token}/jobs`;
  if (ats === 'lever') return `https://api.lever.co/v0/postings/${token}?mode=json`;
  if (ats === 'ashby') return `https://api.ashbyhq.com/posting-api/job-board/${token}`;
  if (ats === 'smartrecruiters') return `https://api.smartrecruiters.com/v1/companies/${token}/postings`;
  return '';
}
function normalizeAtsJobs(ats: string, json: any): Array<{ title: string; location: string; url: string; postedAt: string }> {
  try {
    if (ats === 'greenhouse') {
      return (json?.jobs ?? []).map((j: any) => ({ title: j.title ?? '', location: j.location?.name ?? '', url: j.absolute_url ?? '', postedAt: j.updated_at ?? '' }));
    }
    if (ats === 'lever') {
      const arr = Array.isArray(json) ? json : [];
      return arr.map((p: any) => ({ title: p.text ?? '', location: p.categories?.location ?? '', url: p.hostedUrl ?? '', postedAt: p.createdAt ? new Date(p.createdAt).toISOString() : '' }));
    }
    if (ats === 'ashby') {
      return (json?.jobs ?? []).map((j: any) => ({ title: j.title ?? '', location: j.location ?? '', url: j.jobUrl ?? '', postedAt: j.publishedAt ?? '' }));
    }
    if (ats === 'smartrecruiters') {
      return (json?.content ?? []).map((j: any) => ({ title: j.name ?? '', location: [j.location?.city, j.location?.region, j.location?.country].filter(Boolean).join(', '), url: `https://jobs.smartrecruiters.com/${j.id}`, postedAt: j.releasedDate ?? '' }));
    }
  } catch { /* fall through */ }
  return [];
}
const FRESHER_RE = /fresher|freshers|entry[\s-]?level|trainee|graduate|0[\s-]*1\s*(yr|year)|0[\s-]*2\s*(yr|year)|intern/i;

app.get('/api/companies/near', async (req: Request, res: Response) => {
  const lat = parseFloat(String(req.query.lat ?? ''));
  const lng = parseFloat(String(req.query.lng ?? ''));
  const radiusKm = Math.max(5, Math.min(200, parseFloat(String(req.query.radiusKm ?? '30')) || 30));
  if (isNaN(lat) || isNaN(lng)) {
    res.status(400).json({ error: 'lat and lng query params are required' });
    return;
  }

  // 1. Reverse-geocode the user's coordinates to a city (Nominatim, free, no key).
  let userCity = '';
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=10`, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'JobRadar/0.1 (personal job intelligence)' },
    });
    clearTimeout(timer);
    if (r.ok) {
      const j: any = await r.json();
      userCity = j?.address?.city || j?.address?.town || j?.address?.village || j?.address?.state_district || '';
      if (userCity.toLowerCase() === 'bangalore') userCity = 'Bengaluru';
    }
  } catch { /* city stays empty; distance still works */ }

  // 2. Load the company directory.
  let companies: CompanyDir[] = [];
  try {
    const file = path.join(__dirname, '..', 'data', 'companies.json');
    companies = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    res.json({ city: userCity, lat, lng, radiusKm, near: [], far: [], companiesChecked: 0, note: 'Company directory unavailable.' });
    return;
  }

  // 3. Fetch ATS jobs for companies that have an ATS token (in parallel),
  // and fetch the walk-in RSS feeds once to check for company mentions.
  const atsResults = new Map<string, Array<{ title: string; location: string; url: string; postedAt: string }>>();
  await Promise.all(companies.filter((c) => c.ats && c.atsToken).map(async (c) => {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const r = await fetch(atsJobsUrl(c.ats as string, c.atsToken as string), {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', Accept: 'application/json' },
      });
      clearTimeout(timer);
      if (!r.ok) return;
      const j = await r.json();
      atsResults.set(c.name, normalizeAtsJobs(c.ats as string, j));
    } catch { /* ATS fetch failed; openings stay empty for this company */ }
  }));

  // RSS feed mentions (company name in a recent walk-in/opening post title).
  const feedMentions = new Map<string, { count: number; latest: string }>();
  try {
    const feedItems: Array<{ title: string }> = [];
    await Promise.all(WALKIN_FEEDS.map(async (feed) => {
      try {
        const xml = await fetchFeedText(feed.url);
        for (const it of parseRssItems(xml)) feedItems.push({ title: it.title });
      } catch { /* skip dead feed */ }
    }));
    for (const c of companies) {
      const nameRe = new RegExp(c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const hits = feedItems.filter((it) => nameRe.test(it.title));
      if (hits.length > 0) feedMentions.set(c.name, { count: hits.length, latest: hits[0].title });
    }
  } catch { /* feed mentions stay empty */ }

  // 4. Build per-company results.
  const cityRe = userCity ? new RegExp(userCity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
  const built = companies.map((c) => {
    const distanceKm = c.lat != null && c.lon != null ? Math.round(haversineKm(lat, lng, c.lat, c.lon) * 10) / 10 : null;
    const sameCity = !!cityRe && !!c.city && cityRe.test(c.city);
    const isNear = distanceKm != null ? distanceKm <= radiusKm : sameCity;
    const rawJobs = atsResults.get(c.name) ?? [];
    // Openings: IT/software roles only, non-IT roles rejected. Fresher-friendly
    // first; cap at 5 per company. A job counts as "in your city" when its
    // location names the user's city or is Remote/India-wide.
    const openings = rawJobs
      .filter((j) => OPENING_ROLE_RE.test(j.title) && !NON_IT_ROLE_RE.test(j.title))
      .map((j) => ({
        title: j.title,
        location: j.location,
        url: j.url,
        inUserCity: !!cityRe && (cityRe.test(j.location) || /\bremote\b/i.test(j.location) || /\bindia\b/i.test(j.location)),
        fresherFriendly: FRESHER_RE.test(j.title),
      }))
      .sort((a, b) => (a.fresherFriendly === b.fresherFriendly ? (a.inUserCity === b.inUserCity ? 0 : a.inUserCity ? -1 : 1) : a.fresherFriendly ? -1 : 1))
      .slice(0, 5);
    const mention = feedMentions.get(c.name);
    const hasOpenings = openings.length > 0 || !!mention;
    return {
      name: c.name,
      website: c.website,
      // Careers page from the directory (verified real careers URL, or the
      // ATS board for ATS companies) — never the company homepage.
      careersUrl: c.careersUrl || `https://${c.website}/careers`,
      city: c.city || '',
      distanceKm,
      isNear,
      hasOpenings,
      openings,
      openingCount: openings.length,
      feedMention: mention ? { count: mention.count, latest: mention.latest } : null,
    };
  });

  // Only companies with an opening (ATS role or feed hiring signal) are
  // returned — a nearby company with nothing open is not useful, so it is
  // not listed. Openings first, then nearest.
  const near = built.filter((b) => b.isNear && b.hasOpenings).sort((a, b) => (a.hasOpenings === b.hasOpenings ? (a.distanceKm == null ? 1 : b.distanceKm == null ? -1 : a.distanceKm - b.distanceKm) : a.hasOpenings ? -1 : 1));
  const far = built.filter((b) => !b.isNear && b.hasOpenings).sort((a, b) => (a.distanceKm == null ? 1 : b.distanceKm == null ? -1 : a.distanceKm - b.distanceKm));
  res.json({ city: userCity, lat, lng, radiusKm, near, far, companiesChecked: companies.length });
});

app.post('/api/assessments', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
  const created = normalizeAssessment({ ...(req.body || {}), userId }, db.assessments.length);
  db.assessments.unshift(created);
  writeDb(db);
  res.status(201).json(created);
});

app.put('/api/assessments/:id', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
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
  writeDb(db);
  res.json(updated);
});

app.patch('/api/assessments/:id/done', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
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
  writeDb(db);
  res.json(updated);
});

app.delete('/api/assessments/:id', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
  const idx = db.assessments.findIndex((s) => s.id === req.params.id && s.userId === userId);
  if (idx === -1) {
    res.status(404).json({ error: 'Assessment not found' });
    return;
  }
  const [removed] = db.assessments.splice(idx, 1);
  writeDb(db);
  res.json({ deleted: removed });
});

// ==================== 6. BULK IMPORT / SEED ENDPOINT ====================
app.post('/api/import', (req: Request, res: Response) => {
  const db = readDb();
  const userId = (req as any).userId as string;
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

  writeDb(db);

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

app.listen(PORT, () => {
  console.log(`JobRadar REST API listening on http://localhost:${PORT}`);
});
