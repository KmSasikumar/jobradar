import express, { Request, Response } from 'express';
import cors from 'cors';
import path from 'path';
import { requireAuth } from './middleware/auth';
import authRoutes from './routes/auth.routes';
import statsRoutes from './routes/stats.routes';
import applicationsRoutes from './routes/applications.routes';
import referralsRoutes from './routes/referrals.routes';
import assessmentsRoutes from './routes/assessments.routes';
import walkinsRoutes from './routes/walkins.routes';
import companiesRoutes from './routes/companies.routes';
import { deleteExpiredAssessments, syncFromJson } from './trackerStore';

const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 4000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Public routes
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'JobRadar Command Center API',
    timestamp: new Date().toISOString(),
  });
});
app.use('/api/auth', authRoutes);

// Protected per-account routes
app.use('/api', requireAuth);
app.use('/api', statsRoutes);
app.use('/api/applications', applicationsRoutes);
app.use('/api/referrals', referralsRoutes);
app.use('/api/assessments', assessmentsRoutes);
app.use('/api/walkins', walkinsRoutes);
app.use('/api/companies', companiesRoutes);

// Production SPA serving
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
app.use(express.static(clientDist));
app.get('*', (req: Request, res: Response) => {
  if (req.path.startsWith('/api')) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  res.sendFile(path.join(clientDist, 'index.html'));
});

async function runMaintenance(label: string): Promise<void> {
  try {
    const r = await syncFromJson();
    if (r.synced) {
      console.log(
        `[tracker] (${label}) synced ${r.upserted} rows from db.json into Postgres`
      );
    }
  } catch (err) {
    console.error(`[tracker] (${label}) syncFromJson failed (continuing)`, err);
  }
  try {
    await deleteExpiredAssessments();
  } catch (err) {
    console.error(
      `[tracker] (${label}) expired-assessment cleanup failed (continuing)`,
      err
    );
  }
}

runMaintenance('startup').finally(() => {
  // Bug4 fix: nightly maintenance re-runs sha1-gated syncFromJson alongside
  // expired-assessment cleanup so long-running servers stay synced with db.json.
  setInterval(() => {
    runMaintenance('daily').catch((err) =>
      console.error('[tracker] daily maintenance failed', err)
    );
  }, 24 * 60 * 60 * 1000);

  app.listen(PORT, () => {
    console.log(`JobRadar REST API listening on http://localhost:${PORT}`);
  });
});
