import { Request, Response, Router } from 'express';
import {
  checkForceAllowed,
  getStoredWalkins,
  noteForceRefresh,
  refreshWalkinsLive,
} from '../walkins';
import {
  findRecentWalkinJob,
  getWalkinScanJob,
  startWalkinScan,
} from '../walkinScan';
import { cityFromCoords } from '../companyDirectory';
import { AuthedRequest } from '../middleware/auth';

const router = Router();

router.get('/', (_req: Request, res: Response) => {
  res.json(getStoredWalkins());
});

// Start (or reuse) a real-time streaming scan across all walk-in RSS feeds,
// prioritizing the user's detected city (mirroring POST /api/companies/scan).
router.post('/scan', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const body = req.body || {};
  const force = Boolean(body.force);
  let cityName = String(body.city ?? '').trim();
  const lat = body.lat != null ? Number(body.lat) : null;
  const lng = body.lng != null ? Number(body.lng) : null;

  if (!cityName && lat != null && lng != null && !isNaN(lat) && !isNaN(lng)) {
    try {
      cityName = await cityFromCoords(lat, lng);
    } catch {
      cityName = '';
    }
  }

  const existing = findRecentWalkinJob(userId, cityName || 'Bengaluru', force ? 0 : 60_000);
  if (existing) {
    res.json({
      jobId: existing.id,
      reused: true,
      city: existing.city,
      total: existing.total,
      status: existing.status,
    });
    return;
  }
  if (force) {
    const allowed = checkForceAllowed(userId);
    if (!allowed.ok) {
      res.status(429).json({ error: `Please wait ${allowed.retryAfterSec} seconds before scanning again.` });
      return;
    }
    noteForceRefresh(userId);
  }

  const job = startWalkinScan({
    userId,
    userCity: cityName || 'Bengaluru',
  });
  res.status(202).json({
    jobId: job.id,
    reused: false,
    city: job.city,
    total: job.total,
    status: job.status,
  });
});

// Poll live progress and streaming drive results (mirroring GET /api/companies/scan/:jobId).
router.get('/scan/:jobId', (req: AuthedRequest, res: Response) => {
  res.set('Cache-Control', 'no-store');
  const userId = req.userId as string;
  const job = getWalkinScanJob(req.params.jobId);
  if (!job || job.userId !== userId) {
    res.status(404).json({ error: 'Walk-in scan not found' });
    return;
  }
  res.json({
    jobId: job.id,
    city: job.city,
    total: job.total,
    scanned: job.scanned,
    feedsOk: job.feedsOk,
    feedsFailed: job.feedsFailed,
    status: job.status,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    keptFromEarlier: job.keptFromEarlier,
    results: job.results,
  });
});

// Legacy single-shot refresh endpoint (kept for backwards compatibility)
router.post('/refresh', async (req: AuthedRequest, res: Response) => {
  const force = String(req.query.force ?? '') === 'true';
  const userId = req.userId as string;
  if (force) {
    const allowed = checkForceAllowed(userId);
    if (!allowed.ok) {
      res.status(429).json({
        error:
          'Too many refreshes — the walk-in feeds are checked at most once a minute.',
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
    res
      .status(500)
      .json({ error: 'Walk-in search failed — try again in a minute.' });
  }
});

export default router;
