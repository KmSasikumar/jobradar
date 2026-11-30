import { DeadlineEval } from '../types/jobradar';

const readableDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });

export function getLocalDateString(daysAgo = 0): string {
  const now = new Date();
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysAgo
  );
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseLocalDateMidnight(dateStr?: string): number | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const parts = dateStr.trim().split('T')[0].split('-');
  if (parts.length !== 3) return null;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  const dt = new Date(y, m, d);
  return isNaN(dt.getTime()) ? null : dt.getTime();
}

export function parseLocalDateTimeMs(dtStr?: string): number | null {
  if (!dtStr || typeof dtStr !== 'string') return null;
  const clean = dtStr.trim();
  const match = clean.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (match) {
    const y = parseInt(match[1], 10);
    const m = parseInt(match[2], 10) - 1;
    const d = parseInt(match[3], 10);
    const hh = match[4] !== undefined ? parseInt(match[4], 10) : 17;
    const mm = match[5] !== undefined ? parseInt(match[5], 10) : 0;
    const ss = match[6] !== undefined ? parseInt(match[6], 10) : 0;
    const dt = new Date(y, m, d, hh, mm, ss);
    return isNaN(dt.getTime()) ? null : dt.getTime();
  }
  const fallback = new Date(clean);
  return isNaN(fallback.getTime()) ? null : fallback.getTime();
}

export function getDaysSince(dateStr?: string): number {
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

export function formatReadableDate(dateStr?: string): string {
  const ms = parseLocalDateMidnight(dateStr);
  if (ms === null) return dateStr || '';
  return readableDate.format(ms);
}

export function formatTime12Hour(ms: number): string {
  const dt = new Date(ms);
  let hours = dt.getHours();
  const mins = String(dt.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${mins} ${ampm}`;
}

export function evaluateDeadline(
  datetimeStr?: string,
  nowMs = Date.now()
): DeadlineEval | null {
  const deadlineMs = parseLocalDateTimeMs(datetimeStr);
  if (deadlineMs === null) return null;

  const now = new Date(nowMs);
  const diffMs = deadlineMs - nowMs;
  const dDate = new Date(deadlineMs);
  const isSameDay =
    dDate.getFullYear() === now.getFullYear() &&
    dDate.getMonth() === now.getMonth() &&
    dDate.getDate() === now.getDate();

  const readableDateTime = `${shortDate.format(dDate)}, ${formatTime12Hour(deadlineMs)}`;

  if (diffMs <= 0) {
    const overdueMins = Math.max(1, Math.floor(Math.abs(diffMs) / 60000));
    const overdueDays = Math.floor(overdueMins / 1440);
    const overdueHours = Math.floor((overdueMins % 1440) / 60);
    const agoStr =
      overdueDays > 0
        ? `${overdueDays}d ${overdueHours}h ago`
        : overdueHours > 0
          ? `${overdueHours}h ${overdueMins % 60}m ago`
          : `${overdueMins}m ago`;
    const shortAgo =
      overdueDays > 0
        ? `${overdueDays}d`
        : overdueHours > 0
          ? `${overdueHours}h`
          : `${overdueMins}m`;

    return {
      deadlineMs,
      isOverdue: true,
      isToday: isSameDay,
      badgeText: `OVERDUE ${shortAgo}`,
      badgeTitle: `OVERDUE (${agoStr})`,
      readableDateTime,
    };
  }

  const totalMinutes = Math.max(1, Math.floor(diffMs / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;

  const relativeStr =
    days > 0
      ? `in ${days}d ${hours}h`
      : hours > 0
        ? `in ${hours}h ${mins}m`
        : `in ${mins}m`;

  if (isSameDay) {
    return {
      deadlineMs,
      isOverdue: false,
      isToday: true,
      badgeText: `TODAY ${formatTime12Hour(deadlineMs)} · ${relativeStr}`,
      badgeTitle: `Due today ${formatTime12Hour(deadlineMs)} (${relativeStr})`,
      readableDateTime,
    };
  }

  return {
    deadlineMs,
    isOverdue: false,
    isToday: false,
    badgeText: relativeStr,
    badgeTitle: `Due ${relativeStr}`,
    readableDateTime,
  };
}
