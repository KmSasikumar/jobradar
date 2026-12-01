// Company-scan verification: ATS board URLs, payload normalisation, slug
// discovery, city directory, and the scan-job registry + summary.
// Build first (`npm run build`), then run `node scripts/test-company-scan.js`
// from the server directory. Pure functions only — no network is awaited
// (startScan's background probing is fire-and-forget and never awaited).
const path = require('path');
const S = require(path.join(__dirname, '..', 'dist', 'companyScan.js'));
const D = require(path.join(__dirname, '..', 'dist', 'companyDirectory.js'));
const J = require(path.join(__dirname, '..', 'dist', 'companyJobSources.js'));

let pass = 0, fail = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; console.log(`PASS  ${label}`); }
  else { fail++; console.log(`FAIL  ${label}\n        expected ${JSON.stringify(expected)}\n        actual   ${JSON.stringify(actual)}`); }
}

console.log('--- A. ATS board URLs ---');
check('A1 greenhouse jobs URL', S.atsJobsUrl('greenhouse', 'razorpaysoftwareprivatelimited'), 'https://boards-api.greenhouse.io/v1/boards/razorpaysoftwareprivatelimited/jobs');
check('A2 lever postings URL', S.atsJobsUrl('lever', 'mindtickle'), 'https://api.lever.co/v0/postings/mindtickle?mode=json');
check('A3 ashby board URL', S.atsJobsUrl('ashby', 'acme'), 'https://api.ashbyhq.com/posting-api/job-board/acme');
check('A4 smartrecruiters URL', S.atsJobsUrl('smartrecruiters', 'acme'), 'https://api.smartrecruiters.com/v1/companies/acme/postings');
check('A5 unknown ATS -> empty URL', S.atsJobsUrl('workday', 'acme'), '');

console.log('--- B. ATS payload normalisation ---');
check('B1 greenhouse jobs normalised', S.normalizeAtsJobs('greenhouse', { jobs: [{ title: 'Software Engineer', location: { name: 'Bengaluru' }, absolute_url: 'https://boards.greenhouse.io/x/jobs/1', updated_at: '2026-11-19T00:00:00Z' }] }),
  [{ title: 'Software Engineer', location: 'Bengaluru', url: 'https://boards.greenhouse.io/x/jobs/1', postedAt: '2026-11-19T00:00:00Z' }]);
check('B2 lever postings normalised', S.normalizeAtsJobs('lever', [{ text: 'Backend Engineer', categories: { location: 'Remote' }, hostedUrl: 'https://jobs.lever.co/x/1', createdAt: 1795046400000 }]),
  [{ title: 'Backend Engineer', location: 'Remote', url: 'https://jobs.lever.co/x/1', postedAt: '2026-11-19T00:00:00.000Z' }]);
check('B3 ashby jobs normalised', S.normalizeAtsJobs('ashby', { jobs: [{ title: 'QA Engineer', location: 'Pune, India', jobUrl: 'https://jobs.ashbyhq.com/x/1', publishedAt: '2026-11-18' }] }),
  [{ title: 'QA Engineer', location: 'Pune, India', url: 'https://jobs.ashbyhq.com/x/1', postedAt: '2026-11-18' }]);
check('B4 smartrecruiters content normalised', S.normalizeAtsJobs('smartrecruiters', { content: [{ name: 'Data Engineer', location: { city: 'Chennai', region: 'Tamil Nadu', country: 'India' }, id: 'abc123', releasedDate: '2026-11-17' }] }, 'acme'),
  [{ title: 'Data Engineer', location: 'Chennai, Tamil Nadu, India', url: 'https://jobs.smartrecruiters.com/acme/abc123', postedAt: '2026-11-17' }]);
check('B5 unknown ATS -> no jobs', S.normalizeAtsJobs('workday', { jobs: [{ title: 'X' }] }), []);

console.log('--- C. confirmed company and posting links ---');
check('C1 employer linked board', S.linkedAts(new URL('https://jobs.lever.co/acme/role')), { ats: 'lever', token: 'acme' });
check('C2 rejects a lookalike board domain', S.linkedAts(new URL('https://other.org/jobs.lever.co/acme')), null);
check('C3 rejects invalid board token', S.atsJobsUrl('ashby', '../acme'), '');
check('C4 company page ignores expired and off-domain structured postings',
  J.structuredJobs(`<script type="application/ld+json">${JSON.stringify([
    { '@type': 'JobPosting', title: 'Open', url: '/jobs/open', validThrough: '2026-12-05' },
    { '@type': 'JobPosting', title: 'Expired', url: '/jobs/closed', validThrough: '2026-11-20' },
    { '@type': 'JobPosting', title: 'Other', url: 'https://different.org/jobs/open' },
  ])}</script>`, new URL('https://example.org/careers'), new Date('2026-11-30')).map(j => j.url),
  ['https://example.org/jobs/open']);
const parkJobs = new Map();
J.parseInfoparkJobs(`<div id="job-list"><table>
  <tr><td>30-11-2026</td><td>Engineer</td><td>Employer</td><td>05 Dec 2026</td><td><a href="/company-jobs/details/12/20">Details</a></td></tr>
  <tr><td>20-11-2026</td><td>Expired</td><td>Employer</td><td>25 Nov 2026</td><td><a href="/company-jobs/details/12/21">Details</a></td></tr>
</table></div>`, '2026-11-30', parkJobs);
check('C5 Infopark maps active postings to company ID', parkJobs.get('12').map(j => j.url),
  ['https://infopark.in/company-jobs/details/12/20']);
const tech = new Map();
J.parseTechnoparkJobs([
  { id: 20, company_id: 12, job_title: 'Engineer', closing_date: '2026-12-05', is_walk_in: 0 },
  { id: 21, company_id: 12, job_title: 'Expired', closing_date: '2026-11-25', is_walk_in: 0 },
], '2026-11-30', tech);
check('C6 Technopark maps active postings to company ID', tech.get('12').map(j => j.url),
  ['https://technopark.in/job-details/20?job=Engineer']);

console.log('--- D. city directory ---');
const cities = D.listCities();
check('D1 directory index has unique cities and matches file counts', new Set(cities.map(c => c.slug)).size === cities.length &&
  cities.every(c => D.loadCityDirectory(c.slug)?.companies.length === c.count), true);
const allCities = D.loadAllCompanyCities();
check('D1a nationwide directory includes every indexed entry', allCities.companies.length,
  cities.reduce((count, city) => count + city.count, 0));
check('D2 Bangalore resolves to bengaluru', D.resolveCitySlug('Bangalore'), 'bengaluru');
check('D3 Gurgaon resolves to delhi-ncr', D.resolveCitySlug('Gurgaon'), 'delhi-ncr');
check('D4 unknown city -> null', D.resolveCitySlug('Nowhere City'), null);
const blr = D.loadCityDirectory('bengaluru');
check('D5 existing Bengaluru directory retained', blr?.companies.length >= 383, true);
check('D5a Tirupati District resolves to Tirupati', D.resolveCitySlug('Tirupati District'), 'tirupati');
check('D5b Sri City resolves to its own directory', D.resolveCitySlug('Sri City, Tirupati District'), 'sri-city');
check('D5c park listings retain source links',
  D.loadCityDirectory('kochi')?.companies.some(c => c.sourceUrl?.startsWith('https://infopark.in/companies-profile/')), true);
check('D6 every bengaluru row has name, website and city', blr && blr.companies.every((c) => c.name && c.website && c.city), true);
check('D7 haversine sane (same point 0; Bengaluru-Mumbai 800-900 km)', (() => {
  const d0 = D.haversineKm(12.9716, 77.5946, 12.9716, 77.5946);
  const d1 = D.haversineKm(12.9716, 77.5946, 19.0760, 72.8777);
  return d0 === 0 && d1 > 800 && d1 < 900;
})(), true);

console.log('--- E. scan-job registry + summary ---');
const fakeJob = {
  id: 'scan-test', userId: 'u1', citySlug: 'bengaluru', city: 'Bengaluru',
  directoryCount: 3, total: 3, scanned: 3, status: 'done',
  startedAt: 0, finishedAt: 1,
  results: [
    { openingCount: 2, fresherCount: 1, feedMention: { count: 1, latest: 'x' }, atsSource: 'stored' },
    { openingCount: 0, fresherCount: 0, feedMention: null, atsSource: 'none' },
    { openingCount: 1, fresherCount: 0, feedMention: { count: 2, latest: 'y' }, atsSource: 'discovered' },
  ],
  feeds: { ok: 9, checked: 11, failed: [] },
};
check('E1 scanSummary counts openings, freshers, mentions, boards', S.scanSummary(fakeJob),
  { companies: 3, scanned: 3, withOpenings: 2, fresherOpenings: 1, mentionedInWalkins: 2, boardsFound: 2 });

const tinyDir = {
  slug: 'bengaluru', city: 'Bengaluru', aliases: [], count: 1, updatedAt: '',
  companies: [{ name: 'TestNoBoard Pvt Ltd', website: 'testnoboard.example', city: 'Bengaluru', ats: null, atsToken: null, careersUrl: null, lat: null, lon: null }],
};
const job = S.startScan({ userId: 'u-test', directory: tinyDir, userCity: 'Bengaluru', lat: null, lng: null });
check('E2 startScan returns a running job, retrievable by id', job.status === 'running' && S.getJob(job.id) === job, true);
check('E3 findRunningJob + findRecentJob find the running job', S.findRunningJob('u-test', 'bengaluru') === job && S.findRecentJob('u-test', 'bengaluru') === job, true);

console.log(`\n${fail === 0 ? 'ALL PASS' : 'FAILURES'} — ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
