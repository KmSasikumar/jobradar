const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

let passed = 0;
let failed = 0;

function check(label, condition) {
  if (condition) {
    passed++;
    console.log('PASS ', label);
  } else {
    failed++;
    console.log('FAIL ', label);
  }
}

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function main() {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'jobradar-api-'));
  const dbFile = path.join(scratch, 'db.json');
  fs.writeFileSync(
    dbFile,
    JSON.stringify({ users: [], applications: [], assessments: [], referrals: [] })
  );
  const port = await freePort();
  const child = spawn(process.execPath, ['server/dist/index.js'], {
    stdio: 'ignore',
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: '',
      JOBRADAR_DB_FILE: dbFile,
      JOBRADAR_DB_BAK: dbFile + '.bak',
    },
  });

  async function request(token, method, route, data) {
    const response = await fetch(`http://127.0.0.1:${port}/api/${route}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }

  try {
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        await request('', 'GET', 'health');
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    const signup = async (email) =>
      (
        await request('', 'POST', 'auth/signup', {
          email,
          name: 'QA',
          password: 'qa-local-123',
        })
      ).body;
    const firstUser = await signup('first@example.test');
    const secondUser = await signup('second@example.test');
    const duplicateSignups = await Promise.all([
      request('', 'POST', 'auth/signup', {
        email: 'race@example.test',
        name: 'Race',
        password: 'qa-local-123',
      }),
      request('', 'POST', 'auth/signup', {
        email: 'race@example.test',
        name: 'Race',
        password: 'qa-local-123',
      }),
    ]);
    check(
      'concurrent duplicate signup creates one account',
      duplicateSignups.map((result) => result.status).sort().join(',') === '201,409'
    );
    const base = {
      company: 'Same Co',
      role: 'Developer',
      dateApplied: '2026-11-29',
      status: 'Applied',
      platform: 'Internshala',
      priority: 'normal',
    };

    const [first, second] = await Promise.all([
      request(firstUser.token, 'POST', 'applications', base),
      request(firstUser.token, 'POST', 'applications', {
        ...base,
        company: 'Second Co',
      }),
    ]);
    const list = await request(firstUser.token, 'GET', 'applications');
    check('concurrent creates both survive', first.status === 201 && second.status === 201 && list.body.length === 2);
    check('explicit normal priority survives Internshala default', first.body.priority === 'normal');
    check('duplicate application rejected', (await request(firstUser.token, 'POST', 'applications', base)).status === 409);
    check('impossible date rejected', (await request(firstUser.token, 'POST', 'applications', { ...base, company: 'Bad Date', dateApplied: '2026-02-31' })).status === 400);
    check('empty status patch rejected', (await request(firstUser.token, 'PATCH', `applications/${first.body.id}/status`, {})).status === 400);

    const peer = await request(secondUser.token, 'POST', 'applications', base);
    check('same job in two accounts receives distinct ids', peer.status === 201 && peer.body.id !== first.body.id);

    const assessment = await request(firstUser.token, 'POST', 'assessments', {
      title: 'Test',
      company: 'Same Co',
      deadline: '2026-12-01T10:00',
    });
    check('empty assessment rejected', (await request(firstUser.token, 'POST', 'assessments', {})).status === 400);
    check('string boolean rejected', (await request(firstUser.token, 'PATCH', `assessments/${assessment.body.id}/done`, { done: 'false' })).status === 400);

    const referral = await request(firstUser.token, 'POST', 'referrals', {
      name: 'Person',
      company: 'Same Co',
      role: 'Developer',
    });
    const changed = await request(firstUser.token, 'PUT', `referrals/${referral.body.id}`, {
      name: 'Person Two',
      userId: 'different-owner',
    });
    check('referral update preserves ownership', changed.body.userId === firstUser.user.id);

    const exported = await request(firstUser.token, 'GET', 'export');
    const importUser = await signup('import@example.test');
    const imported = await request(importUser.token, 'POST', 'import', exported.body);
    const importedApp = imported.body.applications.find(
      (application) => application.company === 'Same Co'
    );
    const importedAssessment = imported.body.assessments.find(
      (item) => item.title === 'Test'
    );
    check(
      'cross-account import creates account-scoped ids',
      imported.status === 200 &&
        importedApp &&
        importedApp.id !== first.body.id
    );
    check(
      'cross-account import remaps assessment link',
      importedAssessment &&
        importedAssessment.applicationId === importedApp.id
    );

    const walkins = require('../dist/walkins');
    check('date range uses final day', walkins.parseExplicitDate('28-30 November 2026', '2026-11-29') === '2026-11-30');
    check('impossible feed date rejected', walkins.parseExplicitDate('31 February 2027', '2026-11-29') === null);
  } finally {
    child.kill();
  }

  console.log(`\n${failed ? 'FAILURES' : 'ALL PASS'} — ${passed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
