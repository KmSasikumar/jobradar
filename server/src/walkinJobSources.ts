import { employerHost, loadTechnoparkRows, publicHttpsUrl, technoparkCompanyId } from './companyJobSources';
import { loadCityDirectory } from './companyDirectory';
import { OPENING_ROLE_RE, NON_IT_ROLE_RE, getISTDateString, hasExperienceFloor, isExcludedCompany, type WalkinDrive } from './walkins';

export const TECHNOPARK_WALKIN_SOURCE = 'Technopark official jobs';

export async function loadTechnoparkWalkins(now: Date): Promise<WalkinDrive[]> {
  const companies = new Map(
    ['thiruvananthapuram', 'kollam'].flatMap(slug =>
      (loadCityDirectory(slug)?.companies ?? []).map(company => [technoparkCompanyId(company.sourceUrl), company] as const)),
  );
  const today = getISTDateString(0, now);
  const drives: WalkinDrive[] = [];
  for (const value of await loadTechnoparkRows()) {
    if (!value || typeof value !== 'object') continue;
    const listing = value as Record<string, unknown>;
    const company = companies.get(String(listing.company_id));
    const role = typeof listing.job_title === 'string' ? listing.job_title.trim() : '';
    const date = typeof listing.walk_in_start_date === 'string' ? listing.walk_in_start_date : '';
    if (!company || listing.is_walk_in !== 1 || !OPENING_ROLE_RE.test(role) ||
        NON_IT_ROLE_RE.test(role) || hasExperienceFloor(role) || isExcludedCompany(company.name, role, '') ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today ||
        typeof listing.id !== 'number' || !Number.isSafeInteger(listing.id) || listing.id < 1) continue;
    const url = new URL(`https://technopark.in/job-details/${listing.id}`);
    url.searchParams.set('job', role);
    const time = typeof listing.walk_in_start_time === 'string' && /^\d{2}:\d{2}/.test(listing.walk_in_start_time)
      ? `${listing.walk_in_start_time.slice(0, 5)} IST` : '';
    drives.push({
      company: company.name, role, city: company.city, date, validUntil: date, time,
      venue: '', eligibility: '', mustBring: '', source: TECHNOPARK_WALKIN_SOURCE, notes: '', url: url.href, live: true,
    });
  }
  return drives;
}

export async function reachableWalkinPost(postUrl: string, feedUrl: string): Promise<string | null> {
  const feed = publicHttpsUrl(feedUrl);
  let post = publicHttpsUrl(postUrl);
  if (!feed || !post || employerHost(feed) !== employerHost(post)) return null;
  const signal = AbortSignal.timeout(5000);
  for (let attempt = 0; attempt < 4; attempt++) {
    if (post.pathname === '/') return null;
    try {
      const response = await fetch(post, { signal, redirect: 'manual' });
      await response.body?.cancel();
      if (response.ok) return post.href;
      if (response.status < 300 || response.status >= 400) return null;
      const redirected = publicHttpsUrl(response.headers.get('location'), post.href);
      if (!redirected || employerHost(redirected) !== employerHost(feed)) return null;
      post = redirected;
    } catch {
      return null;
    }
  }
  return null;
}
