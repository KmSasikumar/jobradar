import { Response } from 'express';

export const APPLICATION_STATUSES = [
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
] as const;
export const REFERRAL_STAGES = [
  'Invited',
  'Accepted',
  'Referred',
  'HR Contacted',
  'Closed',
] as const;
export const ASSESSMENT_TYPES = [
  'Assessment',
  'Take-home',
  'Interview',
  'Follow-up',
] as const;

export function isDateOnly(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isDeadline(value: unknown): boolean {
  if (typeof value !== 'string' || value.trim() === '') return false;
  return Number.isFinite(Date.parse(value));
}

export function reject(
  res: Response,
  condition: boolean,
  error: string
): boolean {
  if (!condition) return false;
  res.status(400).json({ error });
  return true;
}
