import { Response, Router } from 'express';
import { normalizeAssessment } from '../db';
import { loadTracker, saveTracker } from '../trackerStore';
import { AuthedRequest, claimForRequest } from '../middleware/auth';

const router = Router();

router.get('/', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  await claimForRequest(userId);
  const db = await loadTracker(userId);
  res.json(db.assessments.filter((s) => s.userId === userId));
});

router.post('/', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const db = await loadTracker(userId);
  const created = normalizeAssessment(
    { ...(req.body || {}), userId },
    db.assessments.length
  );
  db.assessments.unshift(created);
  await saveTracker(userId, db);
  res.status(201).json(created);
});

router.put('/:id', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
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

router.patch('/:id/done', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const db = await loadTracker(userId);
  const idx = db.assessments.findIndex(
    (s) => s.id === req.params.id && s.userId === userId
  );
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

router.delete('/:id', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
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

export default router;
