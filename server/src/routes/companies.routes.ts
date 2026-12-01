import { Request, Response, Router } from 'express';
import {
  ALL_COMPANY_CITIES,
  loadAllCompanyCities,
  cityFromCoords,
  listCities,
  loadCityDirectory,
  resolveCitySlug,
} from '../companyDirectory';
import { findRecentJob, getJob, scanSummary, startScan } from '../companyScan';
import { AuthedRequest } from '../middleware/auth';

const router = Router();
const nationwideOwner = 'shared-public-company-scan';

router.get('/cities', (_req: Request, res: Response) => {
  res.json({ cities: listCities() });
});

router.get('/directory', async (req: Request, res: Response) => {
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
  const slug = resolvedCity === ALL_COMPANY_CITIES ? ALL_COMPANY_CITIES : resolveCitySlug(resolvedCity);
  if (!slug) {
    res.json({
      resolvedCity,
      city: null,
      count: 0,
      companies: [],
      available: listCities(),
    });
    return;
  }
  const dir = slug === ALL_COMPANY_CITIES ? loadAllCompanyCities() : loadCityDirectory(slug);
  if (!dir) {
    res.status(404).json({
      error: 'No company directory for that city yet',
      available: listCities(),
    });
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
    companies: req.query.summary === '1' ? undefined : dir.companies,
    available: listCities(),
  });
});

router.post('/scan', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const body = req.body || {};
  let cityName = String(body.city ?? '').trim();
  const lat = body.lat != null ? Number(body.lat) : null;
  const lng = body.lng != null ? Number(body.lng) : null;
  if (!cityName && lat != null && lng != null && !isNaN(lat) && !isNaN(lng)) {
    cityName = await cityFromCoords(lat, lng);
  }
  const nationwide = cityName === ALL_COMPANY_CITIES;
  const slug = nationwide ? ALL_COMPANY_CITIES : resolveCitySlug(cityName);
  if (!slug) {
    res.status(400).json({
      error: 'City not recognised — no company directory for it yet.',
      resolvedCity: cityName,
      available: listCities(),
    });
    return;
  }
  const dir = slug === ALL_COMPANY_CITIES ? loadAllCompanyCities() : loadCityDirectory(slug);
  if (!dir) {
    res.status(404).json({
      error: 'No company directory for that city yet',
      available: listCities(),
    });
    return;
  }
  const owner = nationwide ? nationwideOwner : userId;
  const existing = findRecentJob(owner, slug, nationwide ? 120_000 : 15_000);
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
  const job = startScan({
    userId: owner,
    directory: dir,
    userCity: nationwide ? '' : dir.city,
    lat: !nationwide && lat != null && Number.isFinite(lat) ? lat : null,
    lng: !nationwide && lng != null && Number.isFinite(lng) ? lng : null,
  });
  res.status(202).json({
    jobId: job.id,
    reused: false,
    city: job.city,
    total: job.total,
    status: job.status,
  });
});

router.get('/scan/:jobId', (req: AuthedRequest, res: Response) => {
  res.set('Cache-Control', 'no-store');
  const userId = req.userId as string;
  const job = getJob(req.params.jobId);
  if (!job || (job.userId !== userId && !(job.citySlug === ALL_COMPANY_CITIES && job.userId === nationwideOwner))) {
    res.status(404).json({ error: 'Scan not found' });
    return;
  }
  const requested = Number(req.query.after);
  const offset = job.status === 'running' && Number.isInteger(requested) &&
    requested >= 0 && requested <= job.results.length ? requested : 0;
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
    offset,
    results: job.results.slice(offset),
  });
});

export default router;
