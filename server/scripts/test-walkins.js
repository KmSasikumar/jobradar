// Walk-in filter verification. Build first (`npm run build`), then run
// `node scripts/test-walkins.js` from the server directory.
const path = require('path');
const W = require(path.join(__dirname, '..', 'dist', 'walkins.js'));

let pass = 0, fail = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; console.log(`PASS  ${label}`); }
  else { fail++; console.log(`FAIL  ${label}\n        expected ${JSON.stringify(expected)}\n        actual   ${JSON.stringify(actual)}`); }
}
function item(title, desc = '', pubDate = '2026-11-17T09:00:00Z', link = '') {
  return { title, desc, pubDate, link: link || 'https://example.com/' + encodeURIComponent(title.slice(0, 40)) };
}

console.log('--- A. the four required titles (classifyItem) ---');

// A1: company must be Infosys, not the headline prefix
// (Drive date kept in the future so the case does not expire — the old
// 25 Nov 2026 date went stale on 26 Nov.)
const a1 = W.classifyItem(item('Infosys Hiring Drive - Bengaluru, 10 Dec 2026 (walk-in)',
  'We are hiring Java Developer freshers, 0-1 years.'), 'FreshersNow');
check('A1 company = Infosys', a1 && a1.company, 'Infosys');
check('A1 date = 2026-12-10', a1 && a1.date, '2026-12-10');
check('A1 city = Bengaluru', a1 && a1.city, 'Bengaluru');

// A2: published 1 Nov, drive on 15 Dec -> must be kept (staleness exemption)
// (Drive date kept in the future so the case does not expire at midnight.)
const a2 = W.classifyItem(item('Walk-in Interview | Python Developer | Bengaluru | 15 Dec 2026',
  'Walk-in on 15 Dec 2026, 10 AM.', '2026-11-01T08:00:00Z'), 'FreshersIndia');
check('A2 kept despite 18-day-old pubDate', a2 !== null, true);
check('A2 date = 2026-12-15', a2 && a2.date, '2026-12-15');
check('A2 role = Python Developer', a2 && a2.role, 'Python Developer');

// A3: remote drive -> city Remote, not blank
const a3 = W.classifyItem(item('Walk-in Drive: Software Engineer - Remote - 2 Dec 2026',
  'Virtual walk-in drive for Software Engineer, work from home.'), 'Apuzz');
check('A3 city = Remote', a3 && a3.city, 'Remote');
check('A3 date = 2026-12-02', a3 && a3.date, '2026-12-02');

// A4: a roundup is a list of drives, never itself a drive — excluded
// outright (defect 2). It must not appear as a "Multiple employers" entry.
const a4 = W.classifyItem(item('Walk-in Drive for Freshers - Multiple Companies - Mumbai',
  'Any graduate. Roles include developer, tester.'), 'FreshersCamp');
check('A4 roundup excluded (never a drive)', a4, null);
check('Undated posts do not appear as today',
  W.classifyItem(item('Walk-in for Java Developer in Bengaluru'), 'FreshersNow'), null);
check('A role without a link to a posting is excluded',
  W.classifyItem(item('Walk-in for Java Developer in Bengaluru on 5 December 2026',
    '', '2026-11-30T10:00:00Z', 'https://example.com/'), 'FreshersNow'), null);

console.log('--- B. company extraction (never split on "walk-in") ---');
check('B1 "Walk-in Drive at Accenture, Chennai | 26 November 2026"',
  W.buildCompany('Walk-in Drive at Accenture, Chennai | 26 November 2026', 'Feed'), 'Accenture');
check('B2 "TCS Walk-in Drive for Java Developer on 22 November 2026 - Bengaluru"',
  W.buildCompany('TCS Walk-in Drive for Java Developer on 22 November 2026 - Bengaluru', 'Feed'), 'TCS');
check('B3 "Amazon Walk-in for SDE-1 | 30 Nov 2026 | Bangalore"',
  W.buildCompany('Amazon Walk-in for SDE-1 | 30 Nov 2026 | Bangalore', 'Feed'), 'Amazon');
check('B4 "Wipro Walk-in Drive - Pune - 23 Nov 2026 - QA Tester"',
  W.buildCompany('Wipro Walk-in Drive - Pune - 23 Nov 2026 - QA Tester', 'Feed'), 'Wipro');
check('B5 no company in title -> feed name',
  W.buildCompany('Walk-in Interview | Python Developer | Bengaluru | 24 Nov 2026', 'FreshersIndia'), 'FreshersIndia');
check('B6 "Walk-in Drive: Software Engineer - Remote - 2 Dec 2026" -> feed name',
  W.buildCompany('Walk-in Drive: Software Engineer - Remote - 2 Dec 2026', 'Apuzz'), 'Apuzz');
check('B7 no headline leaking into the company',
  /Hiring Drive|\($/.test(W.buildCompany('Infosys Hiring Drive - Bengaluru, 25 Nov 2026 (walk-in)', 'Feed')), false);
check('B8 "Soft Suave Walk-In Drive 2026: ... | 29th Nov" -> Soft Suave (not "Trainee")',
  W.buildCompany('Soft Suave Walk-In Drive 2026: Software Engineer – Trainee | 29th Nov', 'JobsCoupe'), 'Soft Suave');

console.log('--- C. roundup detection ---');
check('C1 "10 Walk-in Drives in Bengaluru This Week (28 Nov 2026)"',
  W.isRoundupTitle('10 Walk-in Drives in Bengaluru This Week (28 Nov 2026)'), true);
check('C2 "Walk-in Drive for Freshers - Multiple Companies - Mumbai"',
  W.isRoundupTitle('Walk-in Drive for Freshers - Multiple Companies - Mumbai'), true);
check('C3 a single employer mega drive is NOT a roundup',
  W.isRoundupTitle('Mega Walk-in Drive in Chennai for 2026 Batch'), false);
check('C3b "Mega Walk-in Drive across multiple companies" IS a roundup',
  W.isRoundupTitle('Mega Walk-in Drive across multiple companies in Chennai'), true);
check('C4 a single company drive is NOT a roundup',
  W.isRoundupTitle('TCS Walk-in Drive for Java Developer on 22 November 2026 - Bengaluru'), false);

console.log('--- D. kept behaviour: denylists and staleness still apply ---');
check('D1 BPO/voice title still dropped',
  W.classifyItem(item('Walk-in Drive for Voice Process - Bengaluru - 24 Nov 2026'), 'Feed'), null);
check('D2 non-IT role still dropped',
  W.classifyItem(item('Walk-in Interview: HR Executive, Noida, 22 Nov 2026', 'Human resources.'), 'Feed'), null);
check('D3 no walk-in in title -> dropped',
  W.classifyItem(item('Infosys Hiring Drive - Bengaluru, 25 Nov 2026', 'Java Developer roles'), 'Feed'), null);
check('D4 stale post with no future date still dropped',
  W.classifyItem(item('Walk-in Drive - Software Engineer - Bengaluru', 'Java.', '2026-11-02T09:00:00Z'), 'Feed'), null);
check('D5 a drive whose date already passed is dropped',
  W.classifyItem(item('Walk-in Drive for Java Developer - Bengaluru - 5 November 2026', 'Java.'), 'Feed'), null);

console.log('--- F. live-feed curation (defects 1-4, 7) ---');

// F1: Soft Suave is on the standing HOLD list — never shown, even though
// the role and date are otherwise fine. (The real 28 Nov 2026 case: the
// card showed 28 Nov while the post said 29 Nov.)
check('F1 Soft Suave hold -> dropped',
  W.classifyItem(item('Soft Suave Walk-In Drive 2026: Software Engineer – Trainee | 29th Nov',
    'Fresh graduates can attend. The post Soft Suave Walk-In Drive 2026 appeared first on JobsCoupe.', '2026-11-27T14:16:00Z'), 'JobsCoupe'), null);

// F2: a year-less date in the title is the drive date (was: fell back to
// today, so the card showed the wrong day). Date is computed 5 days out
// so the case stays valid whenever it runs.
const f2d = new Date(Date.now() + 5 * 86400000);
const f2day = f2d.getUTCDate();
const f2ord = f2day === 1 || f2day === 21 || f2day === 31 ? 'st' : f2day === 2 || f2day === 22 ? 'nd' : f2day === 3 || f2day === 23 ? 'rd' : 'th';
const f2mon = f2d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
const f2 = W.classifyItem(item(`TCS Walk-in Drive for Java Developer in Bengaluru on ${f2day}${f2ord} ${f2mon}`,
  'Walk-in for Java Developer, freshers.', new Date().toISOString()), 'FreshersNow');
check('F2 year-less date parsed', f2 && f2.date, f2d.toISOString().slice(0, 10));
check('F2 year-less company = TCS', f2 && f2.company, 'TCS');

// F3: Dreams Soft Solutions is owner-excluded — never re-add
check('F3 Dreams Soft Solutions -> dropped',
  W.classifyItem(item('Dreams Soft Solutions Walk-in Drive for Full Stack Developer - Visakhapatnam - 10 Dec 2026',
    'Full stack developer walk-in.'), 'FreshersNow'), null);

// F4: a fee ask -> dropped; "no fee" stays
check('F4 registration fee -> dropped',
  W.classifyItem(item('Walk-in Drive for Java Developer - Bengaluru - 10 Dec 2026',
    'Registration fee Rs 500. Bring resume.'), 'Feed'), null);
check('F4b no fee -> kept',
  W.classifyItem(item('Walk-in Drive for Java Developer - Bengaluru - 10 Dec 2026',
    'No registration fee. Freshers welcome.'), 'Feed') !== null, true);

// F5: an experience floor -> dropped; "0-1 years" -> kept
check('F5 2+ years experience -> dropped',
  W.classifyItem(item('Walk-in Drive for Java Developer - Bengaluru - 10 Dec 2026',
    'Minimum 2+ years of experience required.'), 'Feed'), null);
check('F5b 0-1 years -> kept',
  W.classifyItem(item('Walk-in Drive for Java Developer - Bengaluru - 10 Dec 2026',
    'We are hiring Java Developer freshers, 0-1 years.'), 'Feed') !== null, true);

// F6: a batch year not including 2026 -> dropped; 2026 batch -> kept
check('F6 2025 batch only -> dropped',
  W.classifyItem(item('Walk-in Drive for Java Developer - Bengaluru - 10 Dec 2026',
    'Open to 2025 batch pass-outs only.'), 'Feed'), null);
check('F6b 2026 batch -> kept',
  W.classifyItem(item('Walk-in Drive for Java Developer - Bengaluru - 10 Dec 2026',
    'Open to 2026 batch.'), 'Feed') !== null, true);

// F7: IIT-only -> dropped
check('F7 IIT only -> dropped',
  W.classifyItem(item('Walk-in Drive for Software Engineer - Bengaluru - 10 Dec 2026',
    'IIT graduates only.'), 'Feed'), null);

// F8: a roundup naming IT roles is still a roundup -> dropped
check('F8 roundup with IT roles -> dropped',
  W.classifyItem(item('Wipro and Intouch CX walk-in drives: 150 openings in Hyderabad and Bengaluru for multiple roles',
    'Walk-in drives for multiple roles.'), 'FrontlinesMedia'), null);

// F9: venue / time / eligibility are extracted when the post carries them
const f9 = W.classifyItem(item('TCS Walk-in Drive for Java Developer on 10 December 2026 - Bengaluru',
  'Venue: TCS, Whitefield, Bengaluru. Walk-in Time: 10 AM to 2 PM. Eligibility: 2026 batch.'), 'FreshersNow');
check('F9 venue extracted', f9 && f9.venue, 'TCS, Whitefield, Bengaluru');
check('F9 time extracted', f9 && f9.time, '10 AM to 2 PM');
check('F9 eligibility extracted', f9 && f9.eligibility, '2026 batch');

// ---------------- E. live refresh: concurrency, history, cache, rate limit ----------------
const rss = (items) => `<?xml version="1.0"?><rss><channel>${items.map((it) =>
  `<item><title><![CDATA[${it.title}]]></title><link>${it.link}</link><pubDate>${it.pub}</pubDate>` +
  `<description><![CDATA[${it.desc || ''}]]></description></item>`).join('')}</channel></rss>`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let feedPlan = {};              // url -> items
let fetchCount = 0;
global.fetch = async (url) => {
  fetchCount++;
  await sleep(300);             // every feed takes 300 ms
  const items = feedPlan[url];
  if (!items) throw new Error('boom');
  return { ok: true, text: async () => rss(items) };
};

(async () => {
  W.clearWalkinHistory();
  console.log('--- E. refresh: Promise.all, history, cache, rate limit ---');
  const feeds = W.WALKIN_FEEDS;
  const X = { title: 'TCS Walk-in Drive for Java Developer on 5 December 2026 - Bengaluru', link: 'https://x.test/1', pub: '2026-11-10T09:00:00Z', desc: 'Java developer, freshers.' };
  const PAST = { title: 'Walk-in Drive for Java Developer - Bengaluru - 5 November 2026', link: 'https://x.test/past', pub: '2026-11-04T09:00:00Z', desc: 'Java.' };
  const Z = { title: 'Zoho Walk-in Drive for Software Engineer - Chennai - 8 December 2026', link: 'https://x.test/z', pub: '2026-11-18T09:00:00Z', desc: 'Software engineer.' };

  feedPlan = {};
  feeds.forEach((f, i) => { feedPlan[f.url] = i === 0 ? [X, PAST] : (i === 1 ? [Z] : []); });
  delete feedPlan[feeds[9].url];   // two feeds down today
  delete feedPlan[feeds[10].url];

  const t0 = Date.now();
  const r1 = await W.refreshWalkinsLive(true);
  const elapsed = Date.now() - t0;
  check('E1 all feeds fetched in parallel (< 1200 ms, not ~3300 ms)', elapsed < 1200, true);
  // Feed list grew to 12 (FreshersWorld added); derive the counts from it
  // instead of hardcoding 11/9.
  check('E2 feeds ok = 10 (2 dead feeds skipped)', r1.feedsOk, feeds.length - 2);
  check('E3 failed feeds reported, not fatal', r1.feedsFailed.length, 2);
  check('E4 drive X present', r1.results.some((d) => d.url === 'https://x.test/1'), true);
  check('E5 past drive never added', r1.results.some((d) => d.url === 'https://x.test/past'), false);
  check('E6 sorted soonest first', r1.results.map((d) => d.date), ['2026-12-05', '2026-12-08']);

  // second refresh: feed 0 drops X, feed 1 drops Z
  feedPlan = {};
  feeds.forEach((f) => { feedPlan[f.url] = []; });
  const before = fetchCount;
  const r2 = await W.refreshWalkinsLive(true);
  check('E7 forced refresh fetched all feeds again', fetchCount - before, feeds.length);
  check('E8 drive X kept after the feed dropped it', r2.results.some((d) => d.url === 'https://x.test/1'), true);
  check('E9 keptFromEarlier counts both kept drives', r2.keptFromEarlier, 2);
  check('E10 newCount = 0 on an empty feed day', r2.newCount, 0);

  // cache: a non-forced call must not fetch
  const beforeCache = fetchCount;
  const r3 = await W.refreshWalkinsLive(false);
  check('E11 non-forced call served from the 30-min cache', fetchCount - beforeCache, 0);
  check('E12 cached payload identical', r3.refreshedAt, r2.refreshedAt);

  // GET /api/walkins source
  const stored = W.getStoredWalkins();
  check('E13 GET list = stored upcoming drives', stored.length, 2);

  // rate limit
  const u = 'user-1';
  const c1 = W.checkForceAllowed(u);
  W.noteForceRefresh(u);
  const c2 = W.checkForceAllowed(u);
  check('E14 first force allowed', c1.ok, true);
  check('E15 second force within a minute blocked', c2.ok, false);
  check('E16 retry hint given', c2.retryAfterSec > 0, true);
  check('E17 a different account is unaffected', W.checkForceAllowed('user-2').ok, true);

  console.log(`\n${fail === 0 ? 'ALL PASS' : 'FAILURES'} — ${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
})();
