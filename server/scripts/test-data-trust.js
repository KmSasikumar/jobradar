// Data-trust verification (Task 4). Each group has a test that FAILS on the
// old code and PASSES after the fix. Build first (`npm run build`), then run
// `node scripts/test-data-trust.js` from the server directory.
// Uses a scratch DB file (never the real db.json) via DB_FILE env override.
const fs = require('fs');
const os = require('os');
const path = require('path');

const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'jobradar-trust-'));
process.env.JOBRADAR_DB_FILE = path.join(SCRATCH, 'db.json');
process.env.JOBRADAR_DB_BAK = path.join(SCRATCH, 'db.json.bak');

const DB = require(path.join(__dirname, '..', 'dist', 'db.js'));

let pass = 0, fail = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; console.log(`PASS  ${label}`); }
  else { fail++; console.log(`FAIL  ${label}\n        expected ${JSON.stringify(expected)}\n        actual   ${JSON.stringify(actual)}`); }
}

console.log('--- 1. stable ids (derived, not minted per read) ---');
const appRow = { company: 'Acme Corp', role: 'Software Engineer', dateApplied: '2026-11-10', platform: 'LinkedIn', status: 'Applied' };
const a1 = DB.normalizeApplication(appRow, 0);
const a2 = DB.normalizeApplication(appRow, 0);
check('1a same row normalises to the same id twice', a1.id === a2.id, true);
check('1b id is derived from company+role+date (stable prefix)', a1.id.startsWith('app-'), true);
check('1c an explicit id is kept', DB.normalizeApplication({ ...appRow, id: 'app-keep-me' }, 0).id, 'app-keep-me');
const r1 = DB.normalizeReferral({ name: 'Jane', company: 'Acme Corp', role: 'SDE' }, 0);
const r2 = DB.normalizeReferral({ name: 'Jane', company: 'Acme Corp', role: 'SDE' }, 0);
check('1d referral ids are stable across reads', r1.id === r2.id, true);
const s1 = DB.normalizeAssessment({ title: 'Acme OA', company: 'Acme Corp', deadline: '2026-11-15' }, 0);
const s2 = DB.normalizeAssessment({ title: 'Acme OA', company: 'Acme Corp', deadline: '2026-11-15' }, 0);
check('1e assessment ids are stable across reads', s1.id === s2.id, true);

console.log('--- 2. atomic writes + backup restore ---');
const good = { users: [], applications: [a1], referrals: [], assessments: [] };
DB.writeDb(good);
check('2a db.json written', fs.existsSync(path.join(SCRATCH, 'db.json')), true);
check('2b .bak written alongside', fs.existsSync(path.join(SCRATCH, 'db.json.bak')), true);
check('2c no .tmp left behind', fs.existsSync(path.join(SCRATCH, 'db.json.tmp')), false);
check('2d round-trip keeps the application', DB.readDb().applications.length, 1);
// Corrupt the file: a parse error must restore the backup, not empty the DB.
fs.writeFileSync(path.join(SCRATCH, 'db.json'), '{not valid json', 'utf8');
const restored = DB.readDb();
check('2e corrupt db.json restores from .bak (no silent empty DB)', restored.applications.length, 1);
check('2f corrupt db.json is repaired on disk', (() => { try { JSON.parse(fs.readFileSync(path.join(SCRATCH, 'db.json'), 'utf8')); return true; } catch { return false; } })(), true);

console.log('--- 3. platform enum (no drift to Other) ---');
check('3a Internshala stays Internshala', DB.normalizeApplication({ ...appRow, platform: 'Internshala' }, 0).platform, 'Internshala');
check('3b Hirist stays Hirist', DB.normalizeApplication({ ...appRow, platform: 'Hirist' }, 0).platform, 'Hirist');
check('3c foundit stays foundit', DB.normalizeApplication({ ...appRow, platform: 'foundit' }, 0).platform, 'foundit');
check('3d backfill from notes: Applied via Internshala', DB.normalizeApplication({ ...appRow, platform: 'Other', notes: 'Applied via Internshala 1793810709. CTC 3-4 LPA.' }, 0).platform, 'Internshala');
check('3e backfill from notes: Applied via Hirist', DB.normalizeApplication({ ...appRow, platform: 'Other', notes: 'Applied via Hirist 1668404' }, 0).platform, 'Hirist');
check('3f backfill from notes: foundit dashboard', DB.normalizeApplication({ ...appRow, platform: 'Other', notes: "foundit Applied dashboard 'Applied 7 minutes ago'" }, 0).platform, 'foundit');
check('3g unknown platform still becomes Other', DB.normalizeApplication({ ...appRow, platform: 'SomeRandomBoard' }, 0).platform, 'Other');

console.log('--- 4. workType null when unknown ---');
check('4a missing workType -> null (not On-site)', DB.normalizeApplication({ company: 'Acme', role: 'SDE', dateApplied: '2026-11-10' }, 0).workType, null);
check('4b explicit Remote kept', DB.normalizeApplication({ ...appRow, workType: 'Remote' }, 0).workType, 'Remote');
check('4c junk workType -> null', DB.normalizeApplication({ ...appRow, workType: 'Work From Home' }, 0).workType, null);

console.log('--- 5. assessment -> application linking ---');
const apps = [
  DB.normalizeApplication({ company: 'Acme Corp', role: 'Software Engineer', dateApplied: '2026-11-10' }, 0),
  DB.normalizeApplication({ company: 'Beta Ltd', role: 'QA Engineer', dateApplied: '2026-11-11' }, 0),
  DB.normalizeApplication({ company: 'Beta Ltd', role: 'SDE', dateApplied: '2026-11-12' }, 0),
];
const asmts = [
  DB.normalizeAssessment({ title: 'Acme OA', company: 'Acme Corp', deadline: '2026-11-15T10:00' }, 0),
  DB.normalizeAssessment({ title: 'Beta take-home', company: 'Beta Ltd', deadline: '2026-11-16T10:00' }, 1),
  DB.normalizeAssessment({ title: 'NoSuchCo screening', company: 'NoSuchCo', deadline: '2026-11-16T10:00' }, 2),
  DB.normalizeAssessment({ title: 'Already linked', company: 'Acme Corp', deadline: '2026-11-15T10:00', applicationId: 'app-pinned' }, 3),
];
const linked = DB.resolveAssessmentLinks(asmts, apps);
check('5a unambiguous company links to the application', linked[0].applicationId, apps[0].id);
check('5b ambiguous company (2 apps) is NOT linked', linked[1].applicationId, undefined);
check('5c no matching company is NOT linked', linked[2].applicationId, undefined);
check('5d an existing applicationId is kept', linked[3].applicationId, 'app-pinned');

console.log('--- 6. response rate counts rejections ---');
const stats = DB.computeResponseStats(
  [
    { status: 'Applied' },
    { status: 'Rejected' },
    { status: 'Rejected' },
    { status: 'Assessment' },
    { status: 'Offer' },
  ],
  []
);
check('6a responded = progressed + rejected (4 of 5)', stats.respondedCount, 4);
check('6b responded rate = 80.0', stats.respondedRate, 80);
check('6c progressed still tracked separately (2 of 5)', stats.progressedCount, 2);
check('6d progressed rate = 40.0', stats.progressedRate, 40);
check('6e rejected counted', stats.rejectedCount, 2);

console.log(`\n${fail === 0 ? 'ALL PASS' : 'FAILURES'} — ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
