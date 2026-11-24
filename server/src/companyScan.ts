import {
  CompanyRow,
  CityDirectory,
  haversineKm,
} from './companyDirectory';
import { NON_IT_ROLE_RE, OPENING_ROLE_RE, WALKIN_FEEDS, fetchFeedText, parseRssItems } from './walkins';

// ==================== COMPANY SCAN (near me, live) ====================
// A scan takes one city directory and checks every company in it:
//   1. its ATS board (Greenhouse / Lever / Ashby / SmartRecruiters, no key)
//      using the stored board token, or one discovered by probing the usual
//      slug shapes when no token is known
//   2. otherwise it is listed with a careers link so it can be checked by hand
//   3. recent walk-in feed mentions are attached as a hiring signal
// The work runs as a background job so the client can poll it and show
// companies appearing as each one is checked.

export interface ScanOpening {
  title: string;
  location: string;
  url: string;
  inUserCity: boolean;
  fresherFriendly: boolean;
}

export interface ScanCompanyResult {
  name: string;
  website: string;
  careersUrl: string;
  city: string;
  distanceKm: number | null;
  ats: string | null;
  atsSource: 'stored' | 'discovered' | 'none';
  openings: ScanOpening[];
  openingCount: number;
  fresherCount: number;
  feedMention: { count: number; latest: string } | null;
  status: 'openings' | 'board-empty' | 'no-board' | 'error';
  error?: string;
}

export interface ScanJob {
  id: string;
  userId: string;
  citySlug: string;
  city: string;
  directoryCount: number;
  total: number;
  scanned: number;
  status: 'running' | 'done';
  startedAt: number;
  finishedAt: number | null;
  results: ScanCompanyResult[];
  feeds: { ok: number; checked: number; failed: Array<{ feed: string; error: string }> };
}

const FRESHER_RE = /fresher|freshers|entry[\s-]?level|trainee|graduate|0[\s-]*1\s*(yr|year)|0[\s-]*2\s*(yr|year)|intern/i;

export function atsJobsUrl(ats: string, token: string): string {
  if (ats === 'greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${token}/jobs`;
  if (ats === 'lever') return `https://api.lever.co/v0/postings/${token}?mode=json`;
  if (ats === 'ashby') return `https://api.ashbyhq.com/posting-api/job-board/${token}`;
  if (ats === 'smartrecruiters') return `https://api.smartrecruiters.com/v1/companies/${token}/postings`;
  return '';
}

export function normalizeAtsJobs(ats: string, json: any): Array<{ title: string; location: string; url: string; postedAt: string }> {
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

// ==================== board discovery ====================
// Most Indian startups use one of the four public boards. When no token is
// stored, the usual slug shapes are probed once per company and the answer is
// cached in memory (a miss is cached too, so a reload does not re-probe).

const DISCOVERY_ATS = ['greenhouse', 'lever', 'ashby'] as const;
const discoveryCache = new Map<string, { ats: string; token: string } | null>();

export function slugCandidates(name: string, website: string): string[] {
  const out: string[] = [];
  const push = (s: string) => {
    const v = s.toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (v.length >= 2 && !out.includes(v)) out.push(v);
  };
  push(name);
  push(name.replace(/\s+/g, '-'));
  push(name.replace(/\s+/g, ''));
  const host = String(website || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  const label = host.split('.')[0];
  push(label);
  return out.slice(0, 2);
}

async function probeBoard(ats: string, token: string): Promise<boolean> {
  const url = atsJobsUrl(ats, token);
  if (!url) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JobRadar/0.2)', Accept: 'application/json' },
    });
    if (!r.ok) return false;
    const j = await r.json();
    // A board that answers with an empty list is still a board.
    return Array.isArray(j) || Array.isArray((j as any)?.jobs) || Array.isArray((j as any)?.content);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function discoverBoard(name: string, website: string): Promise<{ ats: string; token: string } | null> {
  const key = `${name}|${website}`.toLowerCase();
  if (discoveryCache.has(key)) return discoveryCache.get(key) ?? null;
  const slugs = slugCandidates(name, website);
  const attempts: Array<{ ats: string; token: string }> = [];
  for (const slug of slugs) for (const ats of DISCOVERY_ATS) attempts.push({ ats, token: slug });
  const hits = await Promise.all(attempts.map(async (a) => ({ a, ok: await probeBoard(a.ats, a.token) })));
  const found = hits.find((h) => h.ok);
  const value = found ? found.a : null;
  discoveryCache.set(key, value);
  return value;
}

// ==================== one company ====================

async function fetchBoardJobs(ats: string, token: string): Promise<Array<{ title: string; location: string; url: string; postedAt: string }>> {
  const url = atsJobsUrl(ats, token);
  if (!url) return [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', Accept: 'application/json' },
    });
    if (!r.ok) return [];
    return normalizeAtsJobs(ats, await r.json());
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function careersLink(c: CompanyRow): string {
  if (c.careersUrl) return c.careersUrl;
  if (c.ats && c.atsToken) {
    if (c.ats === 'greenhouse') return `https://boards.greenhouse.io/${c.atsToken}`;
    if (c.ats === 'lever') return `https://jobs.lever.co/${c.atsToken}`;
    if (c.ats === 'ashby') return `https://jobs.ashbyhq.com/${c.atsToken}`;
  }
  return c.website ? `https://${c.website}/careers` : '';
}

async function scanCompany(
  c: CompanyRow,
  opts: { userCity: string; lat: number | null; lng: number | null; mentions: Map<string, { count: number; latest: string }> }
): Promise<ScanCompanyResult> {
  const distanceKm = c.lat != null && c.lon != null && opts.lat != null && opts.lng != null
    ? Math.round(haversineKm(opts.lat, opts.lng, c.lat, c.lon) * 10) / 10
    : null;

  let ats = c.ats;
  let token = c.atsToken;
  let atsSource: 'stored' | 'discovered' | 'none' = ats && token ? 'stored' : 'none';

  if (!ats || !token) {
    const found = await discoverBoard(c.name, c.website);
    if (found) {
      ats = found.ats;
      token = found.token;
      atsSource = 'discovered';
    }
  }

  let rawJobs: Array<{ title: string; location: string; url: string; postedAt: string }> = [];
  let error: string | undefined;
  if (ats && token) {
    try {
      rawJobs = await fetchBoardJobs(ats, token);
    } catch (e: any) {
      error = (e && e.message) || String(e);
    }
  }

  const cityRe = opts.userCity ? new RegExp(opts.userCity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
  const openings: ScanOpening[] = rawJobs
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

  const mention = opts.mentions.get(c.name.toLowerCase()) ?? null;
  const status: ScanCompanyResult['status'] = error
    ? 'error'
    : openings.length > 0
      ? 'openings'
      : ats && token
        ? 'board-empty'
        : 'no-board';

  return {
    name: c.name,
    website: c.website,
    careersUrl: careersLink({ ...c, ats, atsToken: token }),
    city: c.city,
    distanceKm,
    ats: ats || null,
    atsSource,
    openings,
    openingCount: openings.length,
    fresherCount: openings.filter((o) => o.fresherFriendly).length,
    feedMention: mention,
    status,
    ...(error ? { error } : {}),
  };
}

// ==================== job registry ====================

const jobs = new Map<string, ScanJob>();
const JOB_TTL_MS = 10 * 60 * 1000;
const RUNNING_JOB_TTL_MS = 60 * 60 * 1000; // B3 fix: 60-min TTL for running scans
const CONCURRENCY = 8;

function pruneJobs(now = Date.now()): void {
  for (const [id, j] of jobs) {
    if (j.status === 'done' && j.finishedAt && now - j.finishedAt > JOB_TTL_MS) jobs.delete(id);
    if (j.status === 'running' && now - j.startedAt > RUNNING_JOB_TTL_MS) jobs.delete(id);
  }
}

export function getJob(id: string): ScanJob | undefined {
  pruneJobs();
  return jobs.get(id);
}

// A scan that finished moments ago is reused, so a page reload does not
// re-probe every board a second time. Anything older is re-scanned.
export function findRecentJob(userId: string, citySlug: string, maxAgeMs = 15000): ScanJob | undefined {
  pruneJobs();
  const now = Date.now();
  for (const j of jobs.values()) {
    if (j.userId !== userId || j.citySlug !== citySlug) continue;
    if (j.status === 'running') return j;
    if (j.finishedAt && now - j.finishedAt <= maxAgeMs) return j;
  }
  return undefined;
}

export function findRunningJob(userId: string, citySlug: string): ScanJob | undefined {
  pruneJobs();
  for (const j of jobs.values()) {
    if (j.status === 'running' && j.userId === userId && j.citySlug === citySlug) return j;
  }
  return undefined;
}

// Bug2 fix: phrase matching so multi-word companies (e.g. "Tata Consultancy Services")
// match feed titles accurately instead of failing single-token lookups.
export function matchFeedMention(
  companyName: string,
  titles: string[]
): { count: number; latest: string } | null {
  const clean = String(companyName || '').trim();
  if (clean.length < 2 || titles.length === 0) return null;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const re = new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, 'i');
  let count = 0;
  let latest = '';
  for (const t of titles) {
    if (re.test(t)) {
      count++;
      latest = t;
    }
  }
  return count > 0 ? { count, latest } : null;
}

// Walk-in feed titles, fetched once per scan and matched by phrase per company.
async function loadFeedMentions(): Promise<{ titles: string[]; feeds: ScanJob['feeds'] }> {
  const failed: Array<{ feed: string; error: string }> = [];
  let ok = 0;
  const settled = await Promise.all(
    WALKIN_FEEDS.map(async (feed) => {
      try {
        return { feed, xml: await fetchFeedText(feed.url), error: null as string | null };
      } catch (e: any) {
        return { feed, xml: '', error: (e && e.message) || String(e) };
      }
    })
  );
  const titles: string[] = [];
  for (const s of settled) {
    if (s.error) { failed.push({ feed: s.feed.name, error: s.error }); continue; }
    ok++;
    for (const it of parseRssItems(s.xml)) titles.push(it.title);
  }
  return { titles, feeds: { ok, checked: WALKIN_FEEDS.length, failed } };
}

export function startScan(opts: {
  userId: string;
  directory: CityDirectory;
  userCity: string;
  lat: number | null;
  lng: number | null;
}): ScanJob {
  pruneJobs();
  const { directory } = opts;
  const job: ScanJob = {
    id: `scan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userId: opts.userId,
    citySlug: directory.slug,
    city: directory.city,
    directoryCount: directory.companies.length,
    total: directory.companies.length,
    scanned: 0,
    status: 'running',
    startedAt: Date.now(),
    finishedAt: null,
    results: [],
    feeds: { ok: 0, checked: 0, failed: [] },
  };
  jobs.set(job.id, job);

  // Fire and forget: the client polls the job for progress.
  (async () => {
    try {
      // The feeds are fetched alongside the companies, not before them: a slow
      // feed must not delay the first results.
      const feedsPromise = loadFeedMentions().catch(() => ({
        titles: [] as string[],
        feeds: { ok: 0, checked: WALKIN_FEEDS.length, failed: [] as Array<{ feed: string; error: string }> },
      }));
      const mentions = new Map<string, { count: number; latest: string }>();
      const queue = [...directory.companies];
      const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
        for (;;) {
          const next = queue.shift();
          if (!next) return;
          let row: ScanCompanyResult;
          try {
            row = await scanCompany(next, { userCity: opts.userCity || directory.city, lat: opts.lat, lng: opts.lng, mentions });
          } catch (e: any) {
            row = {
              name: next.name, website: next.website, careersUrl: careersLink(next), city: next.city,
              distanceKm: null, ats: next.ats, atsSource: 'none', openings: [], openingCount: 0,
              fresherCount: 0, feedMention: null, status: 'error', error: (e && e.message) || String(e),
            };
          }
          job.results.push(row);
          job.scanned++;
        }
      });
      await Promise.all(workers);
      // Attach the walk-in mentions once the feeds land.
      const feedResult = await feedsPromise;
      job.feeds = feedResult.feeds;
      for (const r of job.results) {
        const m = matchFeedMention(r.name, feedResult.titles);
        if (m) r.feedMention = m;
      }
    } finally {
      job.results.sort((a, b) => {
        if (a.openingCount !== b.openingCount) return b.openingCount - a.openingCount;
        if (a.fresherCount !== b.fresherCount) return b.fresherCount - a.fresherCount;
        if (a.distanceKm != null && b.distanceKm != null && a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
        return a.name.localeCompare(b.name);
      });
      job.status = 'done';
      job.finishedAt = Date.now();
    }
  })();

  return job;
}

export function scanSummary(job: ScanJob) {
  const withOpenings = job.results.filter((r) => r.openingCount > 0).length;
  const fresherOpenings = job.results.reduce((n, r) => n + r.fresherCount, 0);
  const mentioned = job.results.filter((r) => r.feedMention).length;
  return {
    companies: job.total,
    scanned: job.scanned,
    withOpenings,
    fresherOpenings,
    mentionedInWalkins: mentioned,
    boardsFound: job.results.filter((r) => r.atsSource !== 'none').length,
  };
}
