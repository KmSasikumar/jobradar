import { getISTDateString, parseExplicitDate, stripCdata } from './walkins';

export interface PublishedJob {
  title: string;
  location: string;
  url: string;
  postedAt: string;
}

export function publicHttpsUrl(value: unknown, base?: string): URL | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(url.hostname) ||
        /\.(?:local|localhost|internal|test|example)$/i.test(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

export async function fetchCareersPage(url: URL): Promise<string> {
  const signal = AbortSignal.timeout(6000);
  let response: Response | undefined;
  let current = url;
  for (let redirects = 0; redirects <= 3; redirects++) {
    response = await fetch(current, {
      redirect: 'manual', signal,
      headers: { Accept: 'text/html', 'User-Agent': 'JobRadar/1.0 (public careers listings)' },
    });
    if (response.status < 300 || response.status >= 400) break;
    const next = publicHttpsUrl(response.headers.get('location'), current.href);
    if (!next || employerHost(next) !== employerHost(url)) break;
    await response.body?.cancel();
    current = next;
  }
  if (!response) throw new Error('Careers page returned no response');
  if (!response.ok) throw new Error(`Careers page returned HTTP ${response.status}`);
  if (!response.body) throw new Error('Careers page returned no content');
  const body = response.body.getReader();
  const decoder = new TextDecoder();
  let result = '';
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await body.read();
      if (done) return result + decoder.decode();
      size += value.length;
      if (size > 2_000_000) throw new Error('Careers page exceeds the scan size limit');
      result += decoder.decode(value, { stream: true });
    }
  } finally {
    await body.cancel().catch(() => {});
  }
}

export function embeddedLinks(html: string, base: URL): URL[] {
  const links = new Map<string, URL>();
  for (const match of html.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/gi)) {
    const url = publicHttpsUrl(stripCdata(match[1]), base.href);
    if (url) links.set(url.href, url);
  }
  return [...links.values()];
}

export function employerHost(url: URL) {
  return url.hostname.replace(/^www\./i, '');
}

export function structuredJobs(html: string, page: URL, now = new Date()): PublishedJob[] {
  const jobs: PublishedJob[] = [];
  function visit(value: any) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (value['@graph']) visit(value['@graph']);
    const types = [value['@type']].flat();
    if (!types.some(type => type === 'JobPosting' || type === 'https://schema.org/JobPosting')) return;
    const url = publicHttpsUrl(value.url || value['@id'], page.href);
    if (!url || employerHost(url) !== employerHost(page) || url.pathname === '/') return;
    const deadline = value.validThrough;
    if (deadline) {
      const end = typeof deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(deadline)
        ? Date.parse(`${deadline}T23:59:59+05:30`) : Date.parse(deadline);
      if (!Number.isFinite(end) || end < now.getTime()) return;
    }
    if (value.datePosted && Date.parse(value.datePosted) > now.getTime()) return;
    const location = [value.jobLocation].flat().map(place => place?.address?.addressLocality)
      .filter(city => typeof city === 'string' && city).join(', ');
    if (typeof value.title !== 'string' || !value.title.trim()) return;
    jobs.push({
      title: value.title.trim(), url: url.href, postedAt: value.datePosted || '',
      location: location || (value.jobLocationType === 'TELECOMMUTE' ? 'Remote' : ''),
    });
  }
  for (const match of html.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visit(JSON.parse(match[1])); } catch { /* Skip malformed metadata. */ }
  }
  return jobs;
}

const infoparkHost = 'infopark.in';

export function infoparkCompanyId(careersUrl?: string | null): string | undefined {
  const url = publicHttpsUrl(careersUrl);
  return url?.hostname === infoparkHost ? url.pathname.match(/^\/jobs\/(\d+)\/?$/)?.[1] : undefined;
}

function htmlText(text: string) {
  return stripCdata(text.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function parseInfoparkJobs(html: string, today: string, jobs: Map<string, PublishedJob[]>): void {
  const table = html.match(/id=["']job-list["'][\s\S]*?<\/table>/i);
  if (!table) throw new Error('Infopark jobs table unavailable');
  for (const row of table[0].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)];
    if (cells.length < 5) continue;
    const date = parseExplicitDate(htmlText(cells[3][1]), today);
    const href = cells[4][1].match(/href=["']([^"']+)["']/i)?.[1];
    const url = publicHttpsUrl(href, 'https://infopark.in');
    const id = url?.hostname === infoparkHost && url.pathname.match(/^\/company-jobs\/details\/(\d+)\/\d+\/?$/)?.[1];
    const title = htmlText(cells[1][1]);
    if (!id || !url || !title || !date || date < today) continue;
    const rows = jobs.get(id) ?? [];
    rows.push({ title, url: url.href, location: '', postedAt: htmlText(cells[0][1]) });
    jobs.set(id, rows);
  }
}

let infoparkCache: { expires: number; promise: Promise<Map<string, PublishedJob[]>> } | undefined;

export function loadInfoparkJobs(): Promise<Map<string, PublishedJob[]>> {
  if (infoparkCache && infoparkCache.expires > Date.now()) return infoparkCache.promise;
  const promise = (async () => {
    const jobs = new Map<string, PublishedJob[]>();
    const today = getISTDateString();
    let page = new URL('https://infopark.in/companies-job');
    const visited = new Set<string>();
    while (!visited.has(page.href) && visited.size < 60) {
      visited.add(page.href);
      const html = await fetchCareersPage(page);
      parseInfoparkJobs(html, today, jobs);
      const next = publicHttpsUrl(html.match(/href=["']([^"']+)["'][^>]*\brel=["']next["']/i)?.[1], page.href);
      if (!next) return jobs;
      if (next.hostname !== infoparkHost || next.pathname !== '/companies-job') break;
      page = next;
    }
    throw new Error('Infopark jobs pagination could not be completed');
  })().catch(error => {
    if (infoparkCache?.promise === promise) infoparkCache.expires = Date.now() + 60_000;
    throw error;
  });
  infoparkCache = { expires: Date.now() + 5 * 60_000, promise };
  return promise;
}

export function technoparkCompanyId(sourceUrl?: string | null): string | undefined {
  const url = publicHttpsUrl(sourceUrl);
  return url?.hostname === 'technopark.in'
    ? url.pathname.match(/^\/company-details\/(\d+)\/?$/)?.[1]
    : undefined;
}

export function parseTechnoparkJobs(data: unknown[], today: string, jobs: Map<string, PublishedJob[]>): void {
  for (const value of data) {
    if (!value || typeof value !== 'object') continue;
    const row = value as Record<string, unknown>;
    if (typeof row.id !== 'number' || typeof row.company_id !== 'number' ||
        typeof row.job_title !== 'string' || !row.job_title.trim() ||
        typeof row.closing_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.closing_date) ||
        row.closing_date < today || row.is_walk_in === 1) continue;
    const id = String(row.company_id);
    const url = new URL(`https://technopark.in/job-details/${row.id}`);
    url.searchParams.set('job', row.job_title);
    const records = jobs.get(id) ?? [];
    records.push({
      title: row.job_title.trim(), url: url.href, location: '',
      postedAt: typeof row.posted_date === 'string' ? row.posted_date : '',
    });
    jobs.set(id, records);
  }
}

let technoparkCache: { expires: number; promise: Promise<unknown[]> } | undefined;

async function fetchTechnoparkPage(page: number): Promise<{ last_page: number; data: unknown[] }> {
  const response = await fetch(`https://technopark.in/api/paginated-jobs?page=${page}&search=&type=`, {
    redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`Technopark jobs returned HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data?.data) || data.current_page !== page ||
      !Number.isInteger(data.last_page) || data.last_page < 1 || data.last_page > 60) {
    throw new Error('Technopark jobs pagination could not be verified');
  }
  return data;
}

export function loadTechnoparkRows(): Promise<unknown[]> {
  if (technoparkCache && technoparkCache.expires > Date.now()) return technoparkCache.promise;
  const promise = (async () => {
    const first = await fetchTechnoparkPage(1);
    const rows = [...first.data];
    for (let page = 2; page <= first.last_page; page += 4) {
      const pages = await Promise.all(Array.from({ length: Math.min(4, first.last_page - page + 1) },
        (_, index) => fetchTechnoparkPage(page + index)));
      for (const result of pages) rows.push(...result.data);
    }
    return rows;
  })().catch(error => {
    if (technoparkCache?.promise === promise) technoparkCache.expires = Date.now() + 60_000;
    throw error;
  });
  technoparkCache = { expires: Date.now() + 90_000, promise };
  return promise;
}

let technoparkJobsSnapshot: { rows: unknown[]; date: string; jobs: Map<string, PublishedJob[]> } | undefined;

export async function loadTechnoparkJobs(): Promise<Map<string, PublishedJob[]>> {
  const rows = await loadTechnoparkRows();
  const date = getISTDateString();
  if (technoparkJobsSnapshot?.rows === rows && technoparkJobsSnapshot.date === date) {
    return technoparkJobsSnapshot.jobs;
  }
  const jobs = new Map<string, PublishedJob[]>();
  parseTechnoparkJobs(rows, date, jobs);
  technoparkJobsSnapshot = { rows, date, jobs };
  return jobs;
}
