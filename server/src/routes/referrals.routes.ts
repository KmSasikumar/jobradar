import { Response, Router } from 'express';
import { normalizeReferral } from '../db';
import { loadTracker, saveTracker, withTrackerMutationLock } from '../trackerStore';
import { AuthedRequest, claimForRequest } from '../middleware/auth';
import { isDateOnly, REFERRAL_STAGES, reject } from './validation';

const router = Router();

router.get('/', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  await claimForRequest(userId);
  const db = await loadTracker(userId);
  res.json(db.referrals.filter((r) => r.userId === userId));
});

router.post('/', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const body = req.body || {};
  if (
    reject(res, !String(body.name || '').trim(), 'Name is required') ||
    reject(res, !String(body.company || '').trim(), 'Company is required') ||
    reject(res, !String(body.role || '').trim(), 'Role is required') ||
    reject(res, body.dateLastContact !== undefined && !isDateOnly(body.dateLastContact), 'Invalid dateLastContact') ||
    reject(res, body.stage !== undefined && !REFERRAL_STAGES.includes(body.stage), 'Invalid referral stage')
  ) return;
  await withTrackerMutationLock(userId, async () => {
    const db = await loadTracker(userId);
    const { id: _id, createdAt: _createdAt, userId: _userId, ...input } = body;
    const created = normalizeReferral({ ...input, userId }, db.referrals.length);
    db.referrals.unshift(created);
    await saveTracker(userId, db);
    res.status(201).json(created);
  });
});

router.put('/:id', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const body = req.body || {};
  if (
    reject(res, body.dateLastContact !== undefined && !isDateOnly(body.dateLastContact), 'Invalid dateLastContact') ||
    reject(res, body.stage !== undefined && !REFERRAL_STAGES.includes(body.stage), 'Invalid referral stage')
  ) return;
  await withTrackerMutationLock(userId, async () => {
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
      { ...prev, ...body, id: prev.id, createdAt: prev.createdAt, userId: prev.userId },
      idx
    );
    db.referrals[idx] = updated;
    await saveTracker(userId, db);
    res.json(updated);
  });
});

router.patch('/:id/stage', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const newStage = req.body?.stage || req.body?.status;
  if (
    reject(res, !REFERRAL_STAGES.includes(newStage), 'A valid referral stage is required') ||
    reject(res, req.body?.dateLastContact !== undefined && !isDateOnly(req.body.dateLastContact), 'Invalid dateLastContact')
  ) return;
  await withTrackerMutationLock(userId, async () => {
    const db = await loadTracker(userId);
    const idx = db.referrals.findIndex(
      (r) => r.id === req.params.id && r.userId === userId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Referral contact not found' });
      return;
    }
    const prev = db.referrals[idx];
    const dateLastContact = req.body?.dateLastContact || prev.dateLastContact;
    const updated = normalizeReferral(
      { ...prev, stage: newStage, status: newStage, dateLastContact },
      idx
    );
    db.referrals[idx] = updated;
    await saveTracker(userId, db);
    res.json(updated);
  });
});

router.delete('/:id', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  await withTrackerMutationLock(userId, async () => {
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
});

export default router;
