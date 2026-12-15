import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getDaysSince, isAppliedLastWeek, isAppliedThisWeek, isTimestampThisWeek, parseLocalDateMidnight,
} from '../src/utils/dates';
import { isDateOnly, isDeadline, reject } from '../src/routes/validation';
import { getLocalDateString } from '../src/db';

test('parseLocalDateMidnight parses date and datetime, rejects junk', () => {
  const ms = parseLocalDateMidnight('2026-12-15');
  assert.equal(ms, new Date(2026, 11, 15).getTime());
  assert.equal(parseLocalDateMidnight('2026-12-15T10:00:00'), ms);
  assert.equal(parseLocalDateMidnight(''), null);
  assert.equal(parseLocalDateMidnight('2026/12/15'), null);
});

test('getDaysSince relative to today', () => {
  assert.equal(getDaysSince(getLocalDateString(0)), 0);
  assert.equal(getDaysSince(getLocalDateString(3)), 3);
  assert.equal(getDaysSince(''), 0);
});

test('isAppliedThisWeek / isAppliedLastWeek windows', () => {
  const app = (daysAgo: number) => ({ dateApplied: getLocalDateString(daysAgo) } as any);
  assert.equal(isAppliedThisWeek(app(0)), true);
  assert.equal(isAppliedThisWeek(app(6)), true);
  assert.equal(isAppliedThisWeek(app(7)), false);
  assert.equal(isAppliedLastWeek(app(7)), true);
  assert.equal(isAppliedLastWeek(app(13)), true);
  assert.equal(isAppliedLastWeek(app(14)), false);
});

test('isTimestampThisWeek', () => {
  assert.equal(isTimestampThisWeek(Date.now()), true);
  assert.equal(isTimestampThisWeek(Date.now() - 30 * 86400000), false);
  assert.equal(isTimestampThisWeek(null), false);
  assert.equal(isTimestampThisWeek(undefined), false);
});

test('isDateOnly validates real calendar dates', () => {
  assert.equal(isDateOnly('2026-12-15'), true);
  assert.equal(isDateOnly('2024-02-29'), true); // leap year
  assert.equal(isDateOnly('2026-02-29'), false);
  assert.equal(isDateOnly('2026-13-01'), false);
  assert.equal(isDateOnly('15-12-2026'), false);
  assert.equal(isDateOnly(20261215), false);
  assert.equal(isDateOnly(null), false);
});

test('isDeadline accepts parseable non-empty strings only', () => {
  assert.equal(isDeadline('2026-12-20T10:00:00+05:30'), true);
  assert.equal(isDeadline(''), false);
  assert.equal(isDeadline('   '), false);
  assert.equal(isDeadline('whenever'), false);
  assert.equal(isDeadline(123), false);
});

test('reject sends 400 only when condition holds', () => {
  const calls: any[] = [];
  const res: any = {
    status(code: number) { calls.push(['status', code]); return this; },
    json(body: any) { calls.push(['json', body]); return this; },
  };
  assert.equal(reject(res, false, 'nope'), false);
  assert.deepEqual(calls, []);
  assert.equal(reject(res, true, 'bad input'), true);
  assert.deepEqual(calls, [['status', 400], ['json', { error: 'bad input' }]]);
});
