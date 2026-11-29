import { Response, Router } from 'express';
import { normalizeApplication } from '../db';
import {
  loadTracker,
  saveTracker,
  withTrackerMutationLock,
} from '../trackerStore';
import { AuthedRequest, claimForRequest } from '../middleware/auth';
import { getDaysSince, parseLocalDateMidnight } from '../utils/dates';
import { APPLICATION_STATUSES, isDateOnly, reject } from './validation';

const router = Router();

router.get('/', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  await claimForRequest(userId);
  const db = await loadTracker(userId);
  const { search, status, platform, workType, dateFrom, dateTo, sort } =
    req.query;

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
    list = list.filter(
      (a) => a.platform === platform || a.source === platform
    );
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

router.post('/', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const body = req.body || {};
  if (
    reject(res, !String(body.company || '').trim(), 'Company is required') ||
    reject(res, !String(body.role || '').trim(), 'Role is required') ||
    reject(res, !isDateOnly(body.dateApplied), 'A valid dateApplied is required') ||
    reject(
      res,
      body.status !== undefined &&
        !APPLICATION_STATUSES.includes(body.status),
      'Invalid application status'
    )
  ) return;

  await withTrackerMutationLock(userId, async () => {
    const db = await loadTracker(userId);
    const { id: _id, createdAt: _createdAt, userId: _userId, ...input } = body;
    const created = normalizeApplication(
      { ...input, userId },
      db.applications.length
    );
    const duplicate = db.applications.some(
      (a) =>
        a.company.trim().toLowerCase() === created.company.trim().toLowerCase() &&
        a.role.trim().toLowerCase() === created.role.trim().toLowerCase() &&
        a.dateApplied === created.dateApplied
    );
    if (duplicate) {
      res.status(409).json({ error: 'This application is already tracked' });
      return;
    }
    db.applications.unshift(created);
    await saveTracker(userId, db);
    res.status(201).json(created);
  });
});

router.put('/:id', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const body = req.body || {};
  if (
    reject(res, body.dateApplied !== undefined && !isDateOnly(body.dateApplied), 'Invalid dateApplied') ||
    reject(
      res,
      body.status !== undefined && !APPLICATION_STATUSES.includes(body.status),
      'Invalid application status'
    )
  ) return;
  await withTrackerMutationLock(userId, async () => {
    const db = await loadTracker(userId);
    const idx = db.applications.findIndex(
      (a) => a.id === req.params.id && a.userId === userId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }
    const prev = db.applications[idx];
    const merged = normalizeApplication(
      {
        ...prev,
        ...body,
        id: prev.id,
        createdAt: prev.createdAt,
        userId: prev.userId,
      },
      idx
    );
    if (merged.nextStepDone && !prev.nextStepDone && merged.nextStepType) {
      const completedAt = Date.now();
      merged.nextStepCompletedAt = completedAt;
      merged.completedSteps = [
        ...(prev.completedSteps || []),
        { type: merged.nextStepType, completedAt },
      ];
    }
    db.applications[idx] = merged;
    await saveTracker(userId, db);
    res.json(merged);
  });
});

router.patch('/:id/status', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const newStatus = req.body?.status;
  if (
    reject(
      res,
      !APPLICATION_STATUSES.includes(newStatus),
      'A valid application status is required'
    )
  ) return;
  await withTrackerMutationLock(userId, async () => {
    const db = await loadTracker(userId);
    const idx = db.applications.findIndex(
      (a) => a.id === req.params.id && a.userId === userId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }
    const prev = db.applications[idx];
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
});

router.delete('/:id', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  await withTrackerMutationLock(userId, async () => {
    const db = await loadTracker(userId);
    const idx = db.applications.findIndex(
      (a) => a.id === req.params.id && a.userId === userId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }
    const [removed] = db.applications.splice(idx, 1);
    await saveTracker(userId, db);
    res.json({ deleted: removed });
  });
});

export default router;
