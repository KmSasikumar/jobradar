import { Response, Router } from 'express';
import { normalizeReferral } from '../db';
import { loadTracker, saveTracker } from '../trackerStore';
import { AuthedRequest, claimForRequest } from '../middleware/auth';

const router = Router();

router.get('/', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  await claimForRequest(userId);
  const db = await loadTracker(userId);
  res.json(db.referrals.filter((r) => r.userId === userId));
});

router.post('/', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const db = await loadTracker(userId);
  const created = normalizeReferral(
    { ...(req.body || {}), userId },
    db.referrals.length
  );
  db.referrals.unshift(created);
  await saveTracker(userId, db);
  res.status(201).json(created);
});

router.put('/:id', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const db = await loadTracker(userId);
  const idx = db.referrals.findIndex(
    (r) => r.id === req.params.id && r.userId === userId
  );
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

router.patch('/:id/stage', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const db = await loadTracker(userId);
  const idx = db.referrals.findIndex(
    (r) => r.id === req.params.id && r.userId === userId
  );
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

router.delete('/:id', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const db = await loadTracker(userId);
  const idx = db.referrals.findIndex(
    (r) => r.id === req.params.id && r.userId === userId
  );
  if (idx === -1) {
    res.status(404).json({ error: 'Referral contact not found' });
    return;
  }
  const [removed] = db.referrals.splice(idx, 1);
  await saveTracker(userId, db);
  res.json({ deleted: removed });
});

export default router;
