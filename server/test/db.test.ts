import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeResponseStats, deriveApplicationId, deriveAssessmentId, deriveReferralId,
  getApplicationDuplicateKey, getAssessmentDuplicateKey, getLocalDateString,
  getReferralDuplicateKey, normalizeApplication, normalizeAssessment,
  normalizeCompanyKey, normalizeReferral, resolveAssessmentLinks, toEpochMs,
} from '../src/db';

test('deriveApplicationId is deterministic and case/space-insensitive', () => {
  const a = deriveApplicationId({ company: 'Acme  Tech', role: 'SDE', dateApplied: '2026-12-01' });
  const b = deriveApplicationId({ company: 'acme tech', role: 'sde', dateApplied: '2026-12-01' });
  assert.equal(a, b);
  assert.match(a, /^app-[0-9a-f]{16}$/);
  assert.notEqual(a, deriveApplicationId({ company: 'Acme Tech', role: 'SDE', dateApplied: '2026-12-02' }));
});

test('deriveReferralId / deriveAssessmentId prefixes and stability', () => {
  assert.match(deriveReferralId({ name: 'A B', company: 'X', role: 'SDE' }), /^ref-[0-9a-f]{16}$/);
  assert.equal(
    deriveAssessmentId({ title: 'OA', company: 'X', deadline: '2026-12-20' }),
    deriveAssessmentId({ title: 'oa', company: 'x', deadline: '2026-12-20' }),
  );
});

test('normalizeCompanyKey strips corporate suffixes', () => {
  assert.equal(normalizeCompanyKey('Volkswagen Group Digital Solutions'), 'volkswagen');
  assert.equal(normalizeCompanyKey('Acme Technologies Pvt Ltd'), 'acme');
  assert.equal(normalizeCompanyKey('  Foo-Bar, Inc. '), 'foo bar');
  assert.equal(normalizeCompanyKey(''), '');
});

test('toEpochMs coerces numbers, numeric strings and ISO strings', () => {
  assert.equal(toEpochMs(1234.9), 1234);
  assert.equal(toEpochMs('1234'), 1234);
  assert.equal(toEpochMs('2026-01-01T00:00:00.000Z'), Date.UTC(2026, 0, 1));
  assert.equal(toEpochMs(null), null);
  assert.equal(toEpochMs(''), null);
  assert.equal(toEpochMs('not a date'), null);
  assert.equal(toEpochMs({}), null);
});

test('normalizeApplication keeps valid fields, defaults invalid ones', () => {
  const app = normalizeApplication({
    company: ' Acme ', role: 'SDE', platform: 'LinkedIn', workType: 'Remote',
    status: 'Interview', dateApplied: '2026-12-01', createdAt: 42,
  });
  assert.equal(app.company, 'Acme');
  assert.equal(app.platform, 'LinkedIn');
  assert.equal(app.workType, 'Remote');
  assert.equal(app.status, 'Interview');
  assert.equal(app.priority, 'normal');
  const bad = normalizeApplication({ status: 'Bogus', platform: 'Nope', dateApplied: 'junk' });
  assert.equal(bad.status, 'Applied');
  assert.equal(bad.platform, 'Other');
  assert.equal(bad.workType, null); // unknown stays unknown, never invented
  assert.match(bad.dateApplied, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(bad.company, 'Unnamed Company');
});

test('normalizeApplication backfills platform from notes and Internshala priority', () => {
  const app = normalizeApplication({ company: 'X', platform: 'Other', notes: 'Applied via Internshala 1793810709' });
  assert.equal(app.platform, 'Internshala');
  assert.equal(app.priority, 'minor');
  const explicit = normalizeApplication({ company: 'X', platform: 'Internshala', priority: 'high' });
  assert.equal(explicit.priority, 'high');
});

test('normalizeApplication clears next-step fields when type invalid', () => {
  const app = normalizeApplication({ company: 'X', nextStepType: 'Party', nextStepLink: 'https://x.example' });
  assert.equal(app.nextStepType, '');
  assert.equal(app.nextStepLink, '');
  assert.equal(app.nextStepDone, false);
});

test('normalizeReferral / normalizeAssessment defaults', () => {
  const ref = normalizeReferral({ name: 'A', stage: 'Accepted' });
  assert.equal(ref.stage, 'Accepted');
  assert.equal(ref.status, 'Accepted');
  assert.equal(normalizeReferral({ stage: 'Nope' }).stage, 'Invited');
  const asmt = normalizeAssessment({ type: 'Interview', company: 'X', completedAt: '2026-01-01T00:00:00.000Z' });
  assert.equal(asmt.type, 'Interview');
  assert.equal(asmt.title, 'Interview Round');
  assert.equal(asmt.completedAt, Date.UTC(2026, 0, 1));
  assert.equal(normalizeAssessment({ type: 'Quiz' }).type, 'Assessment');
});

test('duplicate keys normalize case and whitespace', () => {
  assert.equal(
    getApplicationDuplicateKey({ company: ' Acme  Tech ', role: 'SDE', dateApplied: '2026-12-01' }),
    'acme tech||sde||2026-12-01',
  );
  assert.equal(getReferralDuplicateKey({ name: 'A B', company: 'X', role: 'SDE' }), 'a b||x||sde');
  assert.equal(getAssessmentDuplicateKey({ title: 'OA', company: 'X', deadline: '2026-12-20' }), 'oa||x||2026-12-20');
});

test('resolveAssessmentLinks links only unambiguous matches', () => {
  const apps = [
    normalizeApplication({ id: 'a1', company: 'Acme Technologies', dateApplied: '2026-12-01' }),
    normalizeApplication({ id: 'a2', company: 'Beta', dateApplied: '2026-12-01' }),
    normalizeApplication({ id: 'a3', company: 'Beta', role: 'Other', dateApplied: '2026-12-02' }),
  ];
  const [linked, ambiguous, unmatched, kept] = resolveAssessmentLinks([
    normalizeAssessment({ company: 'Acme', deadline: '2026-12-10' }),
    normalizeAssessment({ company: 'Beta', deadline: '2026-12-10' }),
    normalizeAssessment({ company: 'Gamma', deadline: '2026-12-10' }),
    normalizeAssessment({ company: 'Beta', deadline: '2026-12-10', applicationId: 'preset' }),
  ], apps);
  assert.equal(linked.applicationId, 'a1');
  assert.equal(ambiguous.applicationId, undefined);
  assert.equal(unmatched.applicationId, undefined);
  assert.equal(kept.applicationId, 'preset');
});

test('computeResponseStats counts rejections as responses', () => {
  const stats = computeResponseStats([
    { status: 'Applied' }, { status: 'Rejected' }, { status: 'Interview' },
    { status: 'Applied', nextStepType: 'Assessment' },
  ], []);
  assert.deepEqual(stats, {
    total: 4, respondedCount: 3, respondedRate: 75,
    progressedCount: 2, progressedRate: 50, rejectedCount: 1,
  });
  assert.equal(computeResponseStats([], []).respondedRate, 0);
});

test('computeResponseStats uses linked assessments and completed steps', () => {
  const stats = computeResponseStats([
    { id: 'a1', status: 'Applied' },
    { id: 'a2', status: 'Applied', completedSteps: [{ type: 'Take-home' }] },
    { id: 'a3', status: 'Applied' },
  ], [{ applicationId: 'a1', type: 'Interview' }, { applicationId: 'a3', type: 'Follow-up' }]);
  assert.equal(stats.progressedCount, 2);
});

test('getLocalDateString format and offset', () => {
  assert.match(getLocalDateString(0), /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(getLocalDateString(1) < getLocalDateString(0));
});
