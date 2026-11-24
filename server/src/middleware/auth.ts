import { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { User } from '../types';
import { findUserById, listUsers } from '../userStore';
import { claimLegacyRecords } from '../trackerStore';

// Passwords are stored only as bcrypt hashes. Sessions are JWTs (30 days).
const JWT_SECRET =
  process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.JWT_SECRET) {
  console.warn(
    '[auth] JWT_SECRET not set — using an ephemeral secret (sessions will not survive restarts). Set JWT_SECRET in production.'
  );
}

export interface AuthedRequest extends Request {
  userId?: string;
}

export function publicUser(u: User) {
  return { id: u.id, name: u.name, email: u.email, headline: u.headline || '' };
}

export function signToken(u: User): string {
  return jwt.sign({ userId: u.id, email: u.email }, JWT_SECRET, {
    expiresIn: '30d',
  });
}

export function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { userId: string };
    req.userId = payload.userId;
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized' });
  }
}

// Self-healing claim: the first (owner) account claims any unclaimed legacy
// records (userId null). Runs on signup AND on sign-in so re-seeded records
// are reclaimed automatically. Later accounts never claim.
export async function claimLegacyRecordsIfOwner(user: User): Promise<boolean> {
  const users = await listUsers();
  const isFirst = users.length > 0 && users[0].id === user.id;
  if (!isFirst) return false;
  const claimed = await claimLegacyRecords(user.id);
  return claimed > 0;
}

// Claim for an already-authenticated request (dashboard loads).
export async function claimForRequest(userId: string): Promise<void> {
  const me = await findUserById(userId);
  if (me) {
    await claimLegacyRecordsIfOwner(me);
    return;
  }
  const users = await listUsers();
  if (users.length === 0) {
    await claimLegacyRecords(userId);
  }
}
