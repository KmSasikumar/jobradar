import { JobApplication } from '../types';

// Parse YYYY-MM-DD to local midnight timestamp
export function parseLocalDateMidnight(dateStr: string): number | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const parts = dateStr.trim().split('T')[0].split('-');
  if (parts.length !== 3) return null;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  const dt = new Date(y, m, d);
  return isNaN(dt.getTime()) ? null : dt.getTime();
}

export function getDaysSince(dateStr: string): number {
  const ms = parseLocalDateMidnight(dateStr);
  if (ms === null) return 0;
  const now = new Date();
  const todayMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  return Math.round((todayMs - ms) / 86400000);
}

export function isAppliedThisWeek(appItem: JobApplication): boolean {
  const days = getDaysSince(appItem.dateApplied);
  return days >= 0 && days < 7;
}

export function isAppliedLastWeek(appItem: JobApplication): boolean {
  const days = getDaysSince(appItem.dateApplied);
  return days >= 7 && days < 14;
}

export function isTimestampThisWeek(ts?: number | null): boolean {
  if (!ts || isNaN(Number(ts))) return false;
  const now = new Date();
  const todayMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const sixDaysAgoMidnight = todayMidnight - 6 * 86400000;
  return (
    Number(ts) >= sixDaysAgoMidnight &&
    Number(ts) <= now.getTime() + 86400000
  );
}
