import { Response, Router } from 'express';
import { normalizeAssessment } from '../db';
import { loadTracker, saveTracker, withTrackerMutationLock } from '../trackerStore';
import { AuthedRequest, claimForRequest } from '../middleware/auth';
import { ASSESSMENT_TYPES, isDeadline, reject } from './validation';

const router = Router();

router.get('/', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  await claimForRequest(userId);
  const db = await loadTracker(userId);
  res.json(db.assessments.filter((s) => s.userId === userId));
});

router.post('/', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const body = req.body || {};
  if (
    reject(res, !String(body.title || '').trim(), 'Title is required') ||
    reject(res, !String(body.company || '').trim(), 'Company is required') ||
    reject(res, !isDeadline(body.deadline), 'A valid deadline is required') ||
    reject(res, body.type !== undefined && !ASSESSMENT_TYPES.includes(body.type), 'Invalid assessment type') ||
    reject(res, body.done !== undefined && typeof body.done !== 'boolean', 'done must be a boolean')
  ) return;
  await withTrackerMutationLock(userId, async () => {
    const db = await loadTracker(userId);
    const { id: _id, createdAt: _createdAt, userId: _userId, ...input } = body;
    const created = normalizeAssessment({ ...input, userId }, db.assessments.length);
    db.assessments.unshift(created);
    await saveTracker(userId, db);
    res.status(201).json(created);
  });
});

router.put('/:id', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const body = req.body || {};
  if (
    reject(res, body.deadline !== undefined && !isDeadline(body.deadline), 'Invalid deadline') ||
    reject(res, body.type !== undefined && !ASSESSMENT_TYPES.includes(body.type), 'Invalid assessment type') ||
    reject(res, body.done !== undefined && typeof body.done !== 'boolean', 'done must be a boolean')
  ) return;
  await withTrackerMutationLock(userId, async () => {
    const db = await loadTracker(userId);
    const idx = db.assessments.findIndex(
      (s) => s.id === req.params.id && s.userId === userId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Assessment not found' });
      return;
    }
    const prev = db.assessments[idx];
    const updated = normalizeAssessment(
      { ...prev, ...body, id: prev.id, createdAt: prev.createdAt, userId: prev.userId },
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
});

router.patch('/:id/done', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  if (
    reject(res, req.body?.done !== undefined && typeof req.body.done !== 'boolean', 'done must be a boolean')
  ) return;
  await withTrackerMutationLock(userId, async () => {
    const db = await loadTracker(userId);
    const idx = db.assessments.findIndex(
      (s) => s.id === req.params.id && s.userId === userId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Assessment not found' });
      return;
    }
    const prev = db.assessments[idx];
    const done = req.body?.done !== undefined ? req.body.done : !prev.done;
    const updated = normalizeAssessment(
      { ...prev, done, completedAt: done ? Date.now() : null },
      idx
    );
    db.assessments[idx] = updated;
    await saveTracker(userId, db);
    res.json(updated);
  });
});

router.delete('/:id', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  await withTrackerMutationLock(userId, async () => {
    const db = await loadTracker(userId);
    const idx = db.assessments.findIndex(
      (s) => s.id === req.params.id && s.userId === userId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Assessment not found' });
      return;
    }
    const [removed] = db.assessments.splice(idx, 1);
    await saveTracker(userId, db);
    res.json({ deleted: removed });
  });
});

export default router;
