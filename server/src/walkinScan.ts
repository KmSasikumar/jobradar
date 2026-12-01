import {
  WALKIN_FEEDS,
  WalkinDrive,
  classifyItem,
  fetchFeedText,
  getStoredWalkins,
  parseRssItems,
  replaceWalkinsFromSource,
  upsertUpcomingWalkins,
  walkinStoreKey,
} from './walkins';
import { loadTechnoparkWalkins, reachableWalkinPost, TECHNOPARK_WALKIN_SOURCE } from './walkinJobSources';

// ==================== WALK-IN SCAN (real-time streaming job) ====================
// Mirrors companyScan.ts: starts a background scan across all freshers-job RSS
// feeds and updates job progress/results as EACH feed lands, so mobile users
// on cellular networks see drives stream in immediately without waiting for
// the slowest feed or risking a long-request timeout.

export interface WalkinScanJob {
  id: string;
  userId: string;
  city: string;
  total: number;
  scanned: number;
  feedsOk: number;
  feedsFailed: Array<{ feed: string; error: string }>;
  status: 'running' | 'done';
  startedAt: number;
  finishedAt: number | null;
  keptFromEarlier: number;
  results: WalkinDrive[];
}

const walkinJobs = new Map<string, WalkinScanJob>();
const JOB_TTL_MS = 10 * 60 * 1000;
const CONCURRENCY = 6;

function pruneWalkinJobs(now = Date.now()): void {
  for (const [id, j] of walkinJobs) {
    if (j.status === 'done' && j.finishedAt && now - j.finishedAt > JOB_TTL_MS) {
      walkinJobs.delete(id);
    }
    if (j.status === 'running' && now - j.startedAt > JOB_TTL_MS) {
      walkinJobs.delete(id);
    }
  }
}

export function getWalkinScanJob(id: string): WalkinScanJob | undefined {
  pruneWalkinJobs();
  return walkinJobs.get(id);
}

// Reuse a running job or one that finished moments ago so quick reloads
// don't re-hammer all 11 RSS feeds.
export function findRecentWalkinJob(
  userId: string,
  city?: string,
  maxAgeMs = 15000
): WalkinScanJob | undefined {
  pruneWalkinJobs();
  const now = Date.now();
  for (const j of walkinJobs.values()) {
    if (j.userId !== userId) continue;
    if (city && j.city.trim().toLowerCase() !== city.trim().toLowerCase()) continue;
    if (j.status === 'running') return j;
    if (j.finishedAt && now - j.finishedAt <= maxAgeMs) return j;
  }
  return undefined;
}

export function startWalkinScan(opts: {
  userId: string;
  userCity: string;
}): WalkinScanJob {
  pruneWalkinJobs();
  const preferredCity = opts.userCity || 'Bengaluru';
  const initialStored = getStoredWalkins(preferredCity);
  const job: WalkinScanJob = {
    id: `wscan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userId: opts.userId,
    city: preferredCity,
    total: WALKIN_FEEDS.length + 1,
    scanned: 0,
    feedsOk: 0,
    feedsFailed: [],
    status: 'running',
    startedAt: Date.now(),
    finishedAt: null,
    keptFromEarlier: initialStored.length,
    results: initialStored,
  };
  walkinJobs.set(job.id, job);

  (async () => {
    const now = new Date();
    const seen = new Set<string>();
    const freshKeys = new Set<string>();
    const queue = [...WALKIN_FEEDS];

    const recordResults = (drives: WalkinDrive[], replaceSource?: string) => {
      for (const drive of drives) freshKeys.add(walkinStoreKey(drive));
      job.feedsOk++;
      job.results = replaceSource
        ? replaceWalkinsFromSource(replaceSource, drives, preferredCity)
        : upsertUpcomingWalkins(drives, preferredCity);
      job.keptFromEarlier = job.results.filter(drive => !freshKeys.has(walkinStoreKey(drive))).length;
    };
    const technopark = loadTechnoparkWalkins(now)
      .then(drives => recordResults(drives, TECHNOPARK_WALKIN_SOURCE))
      .catch(error => job.feedsFailed.push({ feed: TECHNOPARK_WALKIN_SOURCE, error: String(error?.message || error) }))
      .finally(() => { job.scanned++; });

    try {
      const workers = Array.from(
        { length: Math.min(CONCURRENCY, queue.length) },
        async () => {
          for (;;) {
            const feed = queue.shift();
            if (!feed) return;
            try {
              const xml = await fetchFeedText(feed.url);
              const items = parseRssItems(xml);
              const feedDrives: WalkinDrive[] = [];
              for (const it of items) {
                const key = it.link || it.title;
                if (seen.has(key)) continue;
                seen.add(key);
                const drive = classifyItem(it, feed.name, now);
                if (drive) feedDrives.push(drive);
              }
              const reachable = await Promise.all(feedDrives.map(async drive => {
                const url = await reachableWalkinPost(drive.url, feed.url);
                return url ? { ...drive, url } : null;
              }));
              recordResults(reachable.filter((drive): drive is WalkinDrive => drive !== null));
            } catch (e: any) {
              job.feedsFailed.push({
                feed: feed.name,
                error: (e && e.message) || String(e),
              });
            } finally {
              job.scanned++;
            }
          }
        }
      );
      await Promise.all([...workers, technopark]);
    } finally {
      job.status = 'done';
      job.finishedAt = Date.now();
    }
  })();

  return job;
}
