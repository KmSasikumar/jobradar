import { test } from 'node:test';
import assert from 'node:assert/strict';
import { embeddedLinks, employerHost, infoparkCompanyId, publicHttpsUrl, structuredJobs } from '../src/companyJobSources';
import { atsJobsUrl, linkedAts, normalizeAtsJobs } from '../src/companyScan';
import { haversineKm, resolveCitySlug } from '../src/companyDirectory';

test('publicHttpsUrl accepts only public https URLs', () => {
  assert.equal(publicHttpsUrl('https://careers.acme.com/jobs')?.hostname, 'careers.acme.com');
  assert.equal(publicHttpsUrl('http://careers.acme.com/jobs'), null);
  assert.equal(publicHttpsUrl('https://localhost/jobs'), null);
  assert.equal(publicHttpsUrl('https://user:pass@acme.com/jobs'), null);
  assert.equal(publicHttpsUrl('https://acme.com:8443/jobs'), null);
  assert.equal(publicHttpsUrl('not a url'), null);
  assert.equal(publicHttpsUrl(42), null);
  assert.equal(publicHttpsUrl('/jobs/1', 'https://acme.com/careers')?.href, 'https://acme.com/jobs/1');
});

test('embeddedLinks dedupes and drops non-https', () => {
  const html = `<a href="/jobs/1">a</a><a href="https://acme.com/jobs/1">b</a>
    <a href="http://acme.com/jobs/2">c</a><img src="https://cdn.acme.com/x.png">`;
  const links = embeddedLinks(html, new URL('https://acme.com/careers'));
  assert.deepEqual(links.map((u) => u.href), ['https://acme.com/jobs/1', 'https://cdn.acme.com/x.png']);
});

test('employerHost strips www', () => {
  assert.equal(employerHost(new URL('https://www.acme.com/jobs')), 'acme.com');
  assert.equal(employerHost(new URL('https://careers.acme.com/jobs')), 'careers.acme.com');
});

test('structuredJobs extracts live JobPosting JSON-LD on same host', () => {
  const page = new URL('https://acme.com/careers');
  const html = `<script type="application/ld+json">${JSON.stringify({
    '@type': 'JobPosting', title: 'Software Engineer', url: 'https://acme.com/jobs/1',
    datePosted: '2026-12-01', validThrough: '2027-01-01',
    jobLocation: { address: { addressLocality: 'Bengaluru' } },
  })}</script>
  <script type="application/ld+json">${JSON.stringify({
    '@type': 'JobPosting', title: 'Expired Role', url: 'https://acme.com/jobs/2', validThrough: '2020-01-01',
  })}</script>
  <script type="application/ld+json">{broken json</script>`;
  const jobs = structuredJobs(html, page, new Date('2026-12-15T00:00:00Z'));
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].title, 'Software Engineer');
  assert.equal(jobs[0].location, 'Bengaluru');
});

test('infoparkCompanyId parses only infopark job URLs', () => {
  assert.equal(infoparkCompanyId('https://infopark.in/jobs/123'), '123');
  assert.equal(infoparkCompanyId('https://acme.com/jobs/123'), undefined);
  assert.equal(infoparkCompanyId(null), undefined);
});

test('atsJobsUrl builds board API URLs and validates tokens', () => {
  assert.equal(atsJobsUrl('greenhouse', 'acme'), 'https://boards-api.greenhouse.io/v1/boards/acme/jobs');
  assert.equal(atsJobsUrl('lever', 'acme'), 'https://api.lever.co/v0/postings/acme?mode=json');
  assert.equal(atsJobsUrl('ashby', 'acme'), 'https://api.ashbyhq.com/posting-api/job-board/acme');
  assert.equal(atsJobsUrl('greenhouse', '../evil'), '');
  assert.equal(atsJobsUrl('unknown', 'acme'), '');
});

test('normalizeAtsJobs maps each ATS shape', () => {
  assert.deepEqual(
    normalizeAtsJobs('greenhouse', { jobs: [{ title: 'SDE', location: { name: 'Pune' }, absolute_url: 'https://x/1', updated_at: '2026-12-01' }] }),
    [{ title: 'SDE', location: 'Pune', url: 'https://x/1', postedAt: '2026-12-01' }],
  );
  const lever = normalizeAtsJobs('lever', [{ text: 'SDE', categories: { location: 'Remote' }, hostedUrl: 'https://x/2', createdAt: 0 }]);
  assert.equal(lever[0].title, 'SDE');
  assert.equal(lever[0].postedAt, ''); // createdAt 0 is falsy in source
  const ashby = normalizeAtsJobs('ashby', { jobs: [
    { title: 'Listed', location: 'BLR', jobUrl: 'https://x/3', publishedAt: '2026-12-01', isListed: true },
    { title: 'Hidden', isListed: false },
  ] });
  assert.equal(ashby.length, 1);
  const sr = normalizeAtsJobs('smartrecruiters', { content: [{ name: 'SDE', id: '99', location: { city: 'Pune', country: 'IN' }, releasedDate: '2026-12-01' }] }, 'acme');
  assert.equal(sr[0].location, 'Pune, IN');
  assert.equal(sr[0].url, 'https://jobs.smartrecruiters.com/acme/99');
  assert.deepEqual(normalizeAtsJobs('greenhouse', null), []);
  assert.deepEqual(normalizeAtsJobs('nope', {}), []);
});

test('linkedAts identifies board links', () => {
  assert.deepEqual(linkedAts(new URL('https://boards.greenhouse.io/acme/jobs/1')), { ats: 'greenhouse', token: 'acme' });
  assert.deepEqual(linkedAts(new URL('https://jobs.lever.co/acme/123')), { ats: 'lever', token: 'acme' });
  assert.deepEqual(linkedAts(new URL('https://jobs.ashbyhq.com/acme')), { ats: 'ashby', token: 'acme' });
  assert.equal(linkedAts(new URL('https://acme.com/careers')), null);
});

test('haversineKm distance sanity', () => {
  assert.equal(Math.round(haversineKm(12.97, 77.59, 12.97, 77.59)), 0);
  const blrChennai = haversineKm(12.97, 77.59, 13.08, 80.27);
  assert.ok(blrChennai > 280 && blrChennai < 310, `got ${blrChennai}`);
});

test('resolveCitySlug returns null for unknown text', () => {
  assert.equal(resolveCitySlug(''), null);
  assert.equal(resolveCitySlug('zzzz-not-a-city'), null);
});
