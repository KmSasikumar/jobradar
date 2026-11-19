// Tests for server/src/trackerStore.ts — the Postgres tracker migration.
// Two modes:
//   A. JSON mode (no pool): scratch db.json via JOBRADAR_DB_FILE —
//      load/save/claim against the real file store.
//   B. Postgres mode (fake pool): a stub pg Pool records every statement
//      the store issues and returns canned rows, so the SQL (upserts,
//      claim UPDATEs, delete-missing, sync guards, meta sha) is verified
//      without a live server. NOTE: this does NOT execute the SQL against
//      real Postgres — no Postgres is installed in this environment
//      (apt: "Unable to locate package postgresql", no docker). The live
//      Render Postgres run is the remaining untested step.
const fs = require('fs');
const os = require('os');
const path = require('path');

const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'jr-tracker-'));
process.env.JOBRADAR_DB_FILE = path.join(SCRATCH, 'db.json');
process.env.JOBRADAR_DB_BAK = path.join(SCRATCH, 'db.json.bak');

const DB = require(path.join(__dirname, '..', 'dist', 'db.js'));
const TS = require(path.join(__dirname, '..', 'dist', 'trackerStore.js'));

let pass = 0;
let fail = 0;
const failures = [];
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    pass++;
    console.log('PASS ', name);
  } else {
    fail++;
    console.log('FAIL ', name);
    console.log('        expected', JSON.stringify(expected));
    console.log('        actual  ', JSON.stringify(actual));
    failures.push(name);
  }
}

// ---------- fake pg pool ----------
class FakeClient {
  constructor(fake) {
    this.fake = fake;
    this.released = false;
  }
  async query(text, params) {
    this.fake.statements.push({ text, params: params || [] });
    return this.fake.handle(text, params || []);
  }
  release() {
    this.released = true;
  }
}
class FakePool {
  constructor() {
    this.statements = [];
    // in-memory tables the fake SELECTs read from
    this.tables = { applications: [], referrals: [], assessments: [] };
    this.meta = {};
  }
  async query(text, params) {
    this.statements.push({ text, params: params || [] });
    return this.handle(text, params || []);
  }
  async connect() {
    return new FakeClient(this);
  }
  handle(text, params) {
    const t = text.replace(/\s+/g, ' ').trim();
    if (/^SELECT \* FROM applications/.test(t)) {
      return { rows: this.tables.applications.filter((r) => r.userId === params[0]), rowCount: 0 };
    }
    if (/^SELECT \* FROM referrals/.test(t)) {
      return { rows: this.tables.referrals.filter((r) => r.userId === params[0]), rowCount: 0 };
    }
    if (/^SELECT \* FROM assessments/.test(t)) {
      return { rows: this.tables.assessments.filter((r) => r.userId === params[0]), rowCount: 0 };
    }
    if (/FROM tracker_meta/.test(t)) {
      const v = this.meta[params[0]];
      return { rows: v === undefined ? [] : [{ value: v }], rowCount: v === undefined ? 0 : 1 };
    }
    if (/^UPDATE (applications|referrals|assessments) SET "userId"/.test(t)) {
      const table = t.match(/^UPDATE (\w+)/)[1];
      let n = 0;
      for (const r of this.tables[table]) {
        if (r.userId === null || r.userId === undefined) {
          r.userId = params[0];
          n++;
        }
      }
      return { rows: [], rowCount: n };
    }
    if (/^INSERT INTO tracker_meta/.test(t)) {
      this.meta.dbjson_sha1 = params[0];
      return { rows: [], rowCount: 1 };
    }
    if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(t)) return { rows: [], rowCount: 0 };
    if (/^CREATE TABLE/.test(t)) return { rows: [], rowCount: 0 };
    if (/^INSERT INTO (applications|referrals|assessments)/.test(t)) {
      return { rows: [], rowCount: 1 };
    }
    if (/^DELETE FROM/.test(t)) return { rows: [], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  }
  resetStatements() {
    this.statements = [];
  }
}

const OWNER = 'user-owner';
const OTHER = 'user-other';

async function main() {
  // ================= A. JSON mode =================
  console.log('--- A. JSON mode (scratch db.json) ---');
  const seed = {
    users: [],
    applications: [
      { company: 'Acme', role: 'SDE', dateApplied: '2026-11-10', platform: 'LinkedIn', status: 'Applied' },
      { company: 'Beta', role: 'SDE', dateApplied: '2026-11-11', platform: 'Naukri', status: 'Applied', userId: OWNER },
      { company: 'Gamma', role: 'SDE', dateApplied: '2026-11-12', platform: 'Indeed', status: 'Applied', userId: OTHER },
    ],
    referrals: [
      { name: 'Ria', company: 'Acme', role: 'SDE', stage: 'Invited', dateLastContact: '2026-11-10' },
    ],
    assessments: [
      { title: 'Acme OA', company: 'Acme', deadline: '2026-11-15', type: 'Assessment', done: false },
    ],
  };
  fs.writeFileSync(process.env.JOBRADAR_DB_FILE, JSON.stringify(seed));

  // A1 loadTracker returns only the caller's rows
  let data = await TS.loadTracker(OWNER);
  check('A1 loadTracker: owner sees own row only', data.applications.map((a) => a.company), ['Beta']);
  check('A1b loadTracker: unclaimed rows not visible pre-claim', data.referrals.length, 0);

  // A2 claimLegacyRecords claims null rows
  const claimed = await TS.claimLegacyRecords(OWNER);
  check('A2 claimLegacyRecords claims 3 rows (1 app + 1 ref + 1 asmt)', claimed, 3);
  data = await TS.loadTracker(OWNER);
  check('A2b owner now sees Acme + Beta', data.applications.map((a) => a.company).sort(), ['Acme', 'Beta']);
  check('A2c referral claimed', data.referrals.map((r) => r.name), ['Ria']);
  check('A2d assessment claimed AND linked to Acme app', data.assessments[0].applicationId, data.applications.find((a) => a.company === 'Acme').id);

  // A3 saveTracker preserves the other user's rows
  const before = DB.readDb();
  data.applications = data.applications.filter((a) => a.company !== 'Acme');
  await TS.saveTracker(OWNER, data);
  const after = DB.readDb();
  check('A3 saveTracker deletes owner Acme row', after.applications.filter((a) => a.userId === OWNER).map((a) => a.company), ['Beta']);
  check('A3b saveTracker keeps other user Gamma row', after.applications.filter((a) => a.userId === OTHER).map((a) => a.company), ['Gamma']);
  check('A3c saveTracker keeps unclaimed-then-claimed referrals', after.referrals.length, 1);

  // ================= B. Postgres mode (fake pool) =================
  console.log('--- B. Postgres mode (fake pool) ---');
  const fake = new FakePool();
  fake.tables.applications = [
    { id: 'app-1', userId: OWNER, company: 'Acme', role: 'SDE', location: 'Bengaluru', workType: null, platform: 'LinkedIn', source: 'LinkedIn', dateApplied: '2026-11-10', status: 'Rejected', link: '', applicationLink: '', salary: '', notes: '', prepNotes: '', nextStepType: '', nextStepDatetime: '', nextStepLink: '', nextStepDone: false, nextStepCompletedAt: null, completedSteps: [], createdAt: 1795118169832 },
  ];
  fake.tables.assessments = [
    { id: 'asmt-1', userId: OWNER, title: 'Acme OA', company: 'Acme', role: '', deadline: '2026-11-15', type: 'Assessment', link: '', done: false, completedAt: null, applicationId: null, notes: '', createdAt: 1795118169832 },
  ];
  TS._setPoolForTests(fake);

  // B1 ensureTrackerTables creates all four tables
  fake.resetStatements();
  await TS.ensureTrackerTables();
  const creates = fake.statements.map((s) => s.text).join(' ');
  check('B1 creates applications table', /CREATE TABLE IF NOT EXISTS applications/.test(creates), true);
  check('B1b creates referrals table', /CREATE TABLE IF NOT EXISTS referrals/.test(creates), true);
  check('B1c creates assessments table', /CREATE TABLE IF NOT EXISTS assessments/.test(creates), true);
  check('B1d creates tracker_meta table', /CREATE TABLE IF NOT EXISTS tracker_meta/.test(creates), true);

  // B2 loadTracker selects by userId and links assessments
  fake.resetStatements();
  const pg = await TS.loadTracker(OWNER);
  const selects = fake.statements.filter((s) => /^SELECT \* FROM/.test(s.text.replace(/\s+/g, ' ')));
  check('B2 loadTracker selects all three tables', selects.length, 3);
  check('B2b selects filter by userId param', selects.every((s) => s.params[0] === OWNER), true);
  check('B2c pg row normalises (Rejected kept, workType null)', [pg.applications[0].status, pg.applications[0].workType], ['Rejected', null]);
  check('B2d assessment linked to Acme app on read', pg.assessments[0].applicationId, 'app-1');

  // B3 saveTracker upserts + deletes missing rows in a transaction
  fake.resetStatements();
  const pgData = {
    users: [],
    applications: [{ ...pg.applications[0], status: 'Interview' }],
    referrals: [],
    assessments: [],
  };
  await TS.saveTracker(OWNER, pgData);
  const tx = fake.statements.map((s) => s.text.replace(/\s+/g, ' ').trim());
  check('B3 saveTracker wraps in a transaction', tx[0] === 'BEGIN' && tx[tx.length - 1] === 'COMMIT', true);
  const upsert = fake.statements.find((s) => /^INSERT INTO applications/.test(s.text));
  check('B3b application upsert uses ON CONFLICT (id)', /ON CONFLICT \(id\) DO UPDATE SET/.test(upsert.text), true);
  check('B3c upsert carries the new status param', upsert.params.includes('Interview'), true);
  const delAsmt = fake.statements.find((s) => /^DELETE FROM assessments/.test(s.text));
  check('B3d removed assessment is deleted (empty list -> delete all for user)', /DELETE FROM assessments WHERE "userId" = \$1$/.test(delAsmt.text.replace(/\s+/g, ' ').trim()), true);
  const delApp = fake.statements.find((s) => /^DELETE FROM applications/.test(s.text));
  check('B3e kept application is NOT deleted (id <> ALL)', /id <> ALL\(\$2\)/.test(delApp.text) && JSON.stringify(delApp.params[1]) === JSON.stringify(['app-1']), true);

  // B4 claimLegacyRecords updates all three tables
  fake.tables.applications.push({ id: 'app-2', userId: null, company: 'Zeta', role: 'SDE', location: 'Bengaluru', workType: null, platform: 'Naukri', source: 'Naukri', dateApplied: '2026-11-13', status: 'Applied', link: '', applicationLink: '', salary: '', notes: '', prepNotes: '', nextStepType: '', nextStepDatetime: '', nextStepLink: '', nextStepDone: false, nextStepCompletedAt: null, completedSteps: [], createdAt: 1795118169832 });
  fake.resetStatements();
  const claimedPg = await TS.claimLegacyRecords(OWNER);
  check('B4 claimLegacyRecords claims the 1 unclaimed row', claimedPg, 1);
  const updates = fake.statements.filter((s) => /^UPDATE/.test(s.text));
  check('B4b claim updates all three tables', updates.length, 3);
  check('B4c claim only touches userId IS NULL', updates.every((s) => /WHERE "userId" IS NULL/.test(s.text)), true);

  // B5 syncFromJson: first run upserts + stores sha; second run skips
  fake.resetStatements();
  const sync1 = await TS.syncFromJson();
  check('B5 syncFromJson first run syncs', sync1.synced, true);
  check('B5b sync upserts seed rows (2 apps + 1 ref + 1 asmt = 4)', sync1.upserted, 4);
  const syncUpsert = fake.statements.find((s) => /^INSERT INTO applications/.test(s.text));
  check('B5c sync upsert preserves claimed userId (COALESCE)', /COALESCE\(applications\."userId", EXCLUDED\."userId"\)/.test(syncUpsert.text), true);
  check('B5d sync upsert keeps further-along status (CASE rank)', /CASE WHEN.*THEN applications\.status ELSE EXCLUDED\.status END/.test(syncUpsert.text.replace(/\s+/g, ' ')), true);
  const metaWrite = fake.statements.find((s) => /tracker_meta/.test(s.text) && /^INSERT/.test(s.text));
  check('B5e sync stores db.json sha in tracker_meta', !!metaWrite, true);
  fake.resetStatements();
  const sync2 = await TS.syncFromJson();
  check('B5f second sync with unchanged file is a no-op', sync2.synced, false);
  check('B5g no-op sync issues no upserts', fake.statements.filter((s) => /^INSERT INTO (applications|referrals|assessments)/.test(s.text)).length, 0);

  TS._setPoolForTests(null);
  fs.rmSync(SCRATCH, { recursive: true, force: true });

  console.log(fail === 0 ? `\nALL PASS — ${pass} passed, 0 failed` : `\nFAILURES — ${pass} passed, ${fail} failed`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('TEST CRASHED', err);
  process.exit(2);
});
