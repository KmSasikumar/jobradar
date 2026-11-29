import { Request, Response, Router } from 'express';
import bcrypt from 'bcryptjs';
import { User } from '../types';
import { createUser, findUserByEmail, findUserById } from '../userStore';
import {
  AuthedRequest,
  claimLegacyRecordsIfOwner,
  publicUser,
  requireAuth,
  signToken,
} from '../middleware/auth';

const router = Router();

router.post('/signup', async (req: Request, res: Response) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const headline = String(req.body?.headline || '').trim().slice(0, 120);
  const password = String(req.body?.password || '');
  if (!name) {
    res.status(400).json({ error: 'Name is required' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'A valid email is required' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters' });
    return;
  }
  try {
    if (await findUserByEmail(email)) {
      res
        .status(409)
        .json({ error: 'An account with this email already exists' });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user: User = {
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      email,
      headline,
      passwordHash,
      createdAt: Date.now(),
    };
    if (!(await createUser(user))) {
      res
        .status(409)
        .json({ error: 'An account with this email already exists' });
      return;
    }
    const claimedLegacy = await claimLegacyRecordsIfOwner(user);
    res.status(201).json({
      token: signToken(user),
      user: publicUser(user),
      claimedLegacy,
    });
  } catch (err) {
    console.error('[auth] signup failed', err);
    res
      .status(500)
      .json({ error: 'Account creation failed — please try again' });
  }
});

router.post('/signin', async (req: Request, res: Response) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  try {
    const user = await findUserByEmail(email);
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
    await claimLegacyRecordsIfOwner(user);
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    console.error('[auth] signin failed', err);
    res.status(500).json({ error: 'Sign-in failed — please try again' });
  }
});

router.get('/me', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const user = await findUserById(req.userId as string);
    if (!user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    res.json(publicUser(user));
  } catch (err) {
    console.error('[auth] me failed', err);
    res.status(500).json({ error: 'Unable to load account' });
  }
});

export default router;
