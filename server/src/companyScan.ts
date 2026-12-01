import {
  CompanyRow,
  CityDirectory,
  haversineKm,
} from './companyDirectory';
import { embeddedLinks, employerHost, fetchCareersPage, infoparkCompanyId, loadInfoparkJobs, loadTechnoparkJobs, technoparkCompanyId, publicHttpsUrl, structuredJobs, type PublishedJob } from './companyJobSources';
import { WALKIN_FEEDS, fetchFeedText, parseRssItems } from './walkins';

// ==================== COMPANY SCAN (near me, live) ====================
// Each company is checked against its configured board, an ATS linked
// from its own site, or a supported public careers page.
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
  sourceUrl?: string;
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
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(token)) return '';
  if (ats === 'greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${token}/jobs`;
  if (ats === 'lever') return `https://api.lever.co/v0/postings/${token}?mode=json`;
  if (ats === 'ashby') return `https://api.ashbyhq.com/posting-api/job-board/${token}`;
  if (ats === 'smartrecruiters') return `https://api.smartrecruiters.com/v1/companies/${token}/postings`;
  return '';
}

export function normalizeAtsJobs(ats: string, json: any, token = ''): PublishedJob[] {
  try {
    if (ats === 'greenhouse') {
      return (json?.jobs ?? []).map((j: any) => ({ title: j.title ?? '', location: j.location?.name ?? '', url: j.absolute_url ?? '', postedAt: j.updated_at ?? '' }));
    }
    if (ats === 'lever') {
      const arr = Array.isArray(json) ? json : [];
      return arr.map((p: any) => ({ title: p.text ?? '', location: p.categories?.location ?? '', url: p.hostedUrl ?? '', postedAt: p.createdAt ? new Date(p.createdAt).toISOString() : '' }));
    }
    if (ats === 'ashby') {
      return (json?.jobs ?? []).filter((j: any) => j.isListed !== false).map((j: any) => ({ title: j.title ?? '', location: j.location ?? '', url: j.jobUrl ?? '', postedAt: j.publishedAt ?? '' }));
    }
    if (ats === 'smartrecruiters') {
      return (json?.content ?? []).map((j: any) => ({ title: j.name ?? '', location: [j.location?.city, j.location?.region, j.location?.country].filter(Boolean).join(', '), url: j.postingUrl || (token && j.id ? `https://jobs.smartrecruiters.com/${encodeURIComponent(token)}/${encodeURIComponent(j.id)}` : ''), postedAt: j.releasedDate ?? '' }));
    }
  } catch { /* fall through */ }
  return [];
}

// Board identity comes from a link discovered on the employer's site.
export function linkedAts(url: URL): { ats: string; token: string } | null {
  const parts = url.pathname.split('/').filter(Boolean);
  const host = url.hostname;
  let ats = '';
  let token: string | undefined = parts[0];
  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io') {
    ats = 'greenhouse';
    if (parts[0] === 'embed') token = url.searchParams.get('for') || undefined;
  } else if (host === 'jobs.lever.co') ats = 'lever';
  else if (host === 'jobs.ashbyhq.com') ats = 'ashby';
  else if (host === 'jobs.smartrecruiters.com' || host === 'careers.smartrecruiters.com') ats = 'smartrecruiters';
  return ats && token && atsJobsUrl(ats, token) ? { ats, token } : null;
}

async function fetchBoardJobs(ats: string, token: string): Promise<PublishedJob[]> {
  const endpoint = atsJobsUrl(ats, token);
  if (!endpoint) throw new Error('Unsupported or invalid careers board');
  const jobs: PublishedJob[] = [];
  for (let offset = 0; offset < 3000; offset += 100) {
    const url = new URL(endpoint);
    if (ats === 'smartrecruiters') {
      url.searchParams.set('limit', '100');
      url.searchParams.set('offset', String(offset));
    }
    const response = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Careers board returned HTTP ${response.status}`);
    const data = await response.json();
    const rows = ats === 'lever' ? data : ats === 'smartrecruiters' ? data?.content : data?.jobs;
    if (!Array.isArray(rows)) throw new Error('Careers board returned no job list');
    jobs.push(...normalizeAtsJobs(ats, data, token));
    if (ats !== 'smartrecruiters' || !rows.length ||
        (typeof data.totalFound === 'number' ? offset + rows.length >= data.totalFound : rows.length < 100)) return jobs;
  }
  throw new Error('Careers board pagination exceeds the scan limit');
}

async function scanEmployerPage(c: CompanyRow): Promise<{
  board: ReturnType<typeof linkedAts>;
  jobs: PublishedJob[];
  careersUrl: string;
}> {
  const provided = publicHttpsUrl(c.careersUrl);
  const site = publicHttpsUrl(c.website?.startsWith('https://') ? c.website : `https://${c.website}`);
  const first = provided || site;
  if (!first) return { board: null, jobs: [], careersUrl: '' };

  const page = first;
  const ownBoard = linkedAts(page);
  if (ownBoard) return { board: ownBoard, jobs: [], careersUrl: page.href };
  const html = await fetchCareersPage(page);
  const links = embeddedLinks(html, page);
  const board = links.map(linkedAts).find(Boolean) ?? null;
  const jobs = structuredJobs(html, page);
  if (board || jobs.length) return { board, jobs, careersUrl: provided?.href ?? '' };
  if (provided) return { board: null, jobs: await scanPostingPages(links, page), careersUrl: page.href };
  const careers = links.find(url =>
    employerHost(url) === employerHost(page) &&
    /\/(?:careers?|jobs?|vacancies|join-us|work-with-us)(?:[/.]|$)/i.test(url.pathname));
  if (!careers || careers.href === page.href) return { board: null, jobs: [], careersUrl: '' };
  const listings = await fetchCareersPage(careers);
  const listingLinks = embeddedLinks(listings, careers);
  const linkedBoard = listingLinks.map(linkedAts).find(Boolean) ?? null;
  const published = structuredJobs(listings, careers);
  return {
    board: linkedBoard,
    jobs: linkedBoard || published.length ? published : await scanPostingPages(listingLinks, careers),
    careersUrl: careers.href,
  };
}

async function scanPostingPages(links: URL[], careers: URL): Promise<PublishedJob[]> {
  const detailPages = links.filter(url => employerHost(url) === employerHost(careers) &&
    /\/(?:jobs?|careers?|vacancies|positions?)\/[^/]+/i.test(url.pathname) &&
    url.pathname !== careers.pathname).slice(0, 12);
  const jobs: PublishedJob[] = [];
  for (let start = 0; start < detailPages.length; start += 3) {
    const pages = await Promise.allSettled(detailPages.slice(start, start + 3).map(async page =>
      structuredJobs(await fetchCareersPage(page), page)));
    for (const result of pages) {
      if (result.status === 'fulfilled') jobs.push(...result.value);
    }
    if (pages.length && pages.every(result => result.status === 'rejected') && !jobs.length && start + 3 >= detailPages.length) {
      throw new Error('Employer posting pages could not be checked');
    }
  }
  return jobs;
}

function careersLink(c: CompanyRow): string {
  if (c.careersUrl) return c.careersUrl;
  if (c.ats && c.atsToken) {
    if (c.ats === 'greenhouse') return `https://boards.greenhouse.io/${c.atsToken}`;
    if (c.ats === 'lever') return `https://jobs.lever.co/${c.atsToken}`;
    if (c.ats === 'ashby') return `https://jobs.ashbyhq.com/${c.atsToken}`;
  }
  return '';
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

  let careersUrl = careersLink(c);
  let rawJobs: PublishedJob[] = [];
  let checkedBoard = false;
  let error: string | undefined;
  try {
    const infoparkId = infoparkCompanyId(c.careersUrl);
    const technoparkId = technoparkCompanyId(c.sourceUrl);
    if ((!ats || !token) && (infoparkId || technoparkId)) {
      const parkJobs = infoparkId ? await loadInfoparkJobs() : await loadTechnoparkJobs();
      rawJobs = parkJobs.get(infoparkId || technoparkId || '') ?? [];
      checkedBoard = true;
    } else {
      if (!ats || !token) {
        const found = await scanEmployerPage(c);
        rawJobs = found.jobs;
        careersUrl = found.careersUrl;
        if (found.board) {
          ats = found.board.ats;
          token = found.board.token;
          atsSource = 'discovered';
        }
      }
      if (ats && token) {
        rawJobs.push(...await fetchBoardJobs(ats, token));
        checkedBoard = true;
      }
    }
  } catch (failure) {
    error = failure instanceof Error ? failure.message : String(failure);
  }

  const cityWords = opts.userCity.toLowerCase().replace(/\bbangalore\b/g, 'bengaluru').split(/[^a-z0-9]+/).filter(Boolean).join(' ');
  const seen = new Set<string>();
  const openings: ScanOpening[] = [];
  for (const j of rawJobs) {
    const link = publicHttpsUrl(j.url);
    if (!link || link.pathname === '/' || seen.has(link.href) ||
        typeof j.title !== 'string' || !j.title.trim()) continue;
    seen.add(link.href);
    const location = typeof j.location === 'string' ? j.location : '';
    const locationWords = ` ${location.toLowerCase().replace(/\bbangalore\b/g, 'bengaluru').replace(/[^a-z0-9]+/g, ' ')} `;
    openings.push({
      title: j.title,
      location,
      url: link.href,
      inUserCity: !!cityWords && locationWords.includes(` ${cityWords} `),
      fresherFriendly: FRESHER_RE.test(j.title),
    });
  }
  openings.sort((a, b) => Number(b.inUserCity) - Number(a.inUserCity)
    || Number(b.fresherFriendly) - Number(a.fresherFriendly));

  const mention = opts.mentions.get(c.name.toLowerCase()) ?? null;
  const status: ScanCompanyResult['status'] = error
    ? 'error'
    : openings.length > 0
      ? 'openings'
      : checkedBoard
        ? 'board-empty'
        : 'no-board';

  return {
    name: c.name,
    website: c.website,
    careersUrl: careersUrl || careersLink({ ...c, ats, atsToken: token }),
    sourceUrl: c.sourceUrl || undefined,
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
              name: next.name, website: next.website, careersUrl: careersLink(next),
              sourceUrl: next.sourceUrl || undefined, city: next.city,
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
