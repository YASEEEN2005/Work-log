import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { auth } from '../middleware/auth.js';
import { User, publicUser } from '../models/User.js';

const router = express.Router();

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 10;
const failuresByIp = new Map();

function pruneIp(ip, nowMs) {
  const list = failuresByIp.get(ip);
  if (!list) return [];
  const kept = list.filter((ts) => nowMs - ts < WINDOW_MS);
  if (kept.length === 0) failuresByIp.delete(ip);
  else failuresByIp.set(ip, kept);
  return kept;
}

function recordFailure(ip, nowMs) {
  if (failuresByIp.size > 1000) {
    for (const key of failuresByIp.keys()) pruneIp(key, nowMs);
  }
  const list = pruneIp(ip, nowMs);
  list.push(nowMs);
  failuresByIp.set(ip, list);
}

router.post('/login', async (req, res) => {
  const nowMs = Date.now();
  const ip = req.ip || 'unknown';
  if (pruneIp(ip, nowMs).length >= MAX_FAILURES) {
    return res.status(429).json({ error: 'TOO_MANY_ATTEMPTS' });
  }

  const username =
    typeof req.body?.username === 'string'
      ? req.body.username.trim().toLowerCase()
      : '';
  const password =
    typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    recordFailure(ip, nowMs);
    return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
  }

  const user = await User.findOne({ username });
  if (!user) {
    recordFailure(ip, nowMs);
    return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    recordFailure(ip, nowMs);
    return res.status(401).json({ error: 'INVALID_CREDENTIALS' });
  }

  failuresByIp.delete(ip);
  const token = jwt.sign(
    { sub: String(user._id), tv: user.tokenVersion },
    config.JWT_SECRET,
    { expiresIn: '365d' }
  );

  return res.json({
    token,
    user: publicUser(user),
  });
});

router.get('/me', auth, (req, res) => {
  return res.json({ user: publicUser(req.user) });
});

router.patch('/profile', auth, async (req, res) => {
  const user = req.user;
  const hasName = req.body?.name !== undefined;
  const hasUsername = req.body?.username !== undefined;
  const hasNewPassword =
    typeof req.body?.newPassword === 'string' && req.body.newPassword.length > 0;

  if (!hasName && !hasUsername && !hasNewPassword) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  let changed = false;

  if (hasName) {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 50) {
      return res.status(400).json({ error: 'INVALID_NAME' });
    }
    if (name !== user.name) {
      user.name = name;
      user.nameCustomized = true;
      changed = true;
    }
  }

  if (hasUsername) {
    const username =
      typeof req.body.username === 'string'
        ? req.body.username.trim().toLowerCase()
        : '';
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
      return res.status(400).json({ error: 'INVALID_USERNAME' });
    }
    if (username !== user.username) {
      const taken = await User.exists({ username, _id: { $ne: user._id } });
      if (taken) {
        return res.status(409).json({ error: 'USERNAME_TAKEN' });
      }
      user.username = username;
      user.usernameCustomized = true;
      changed = true;
    }
  }

  let newToken;
  if (hasNewPassword) {
    const currentPassword =
      typeof req.body?.currentPassword === 'string'
        ? req.body.currentPassword
        : '';
    const newPassword = req.body.newPassword;

    if (!currentPassword) {
      return res.status(400).json({ error: 'CURRENT_PASSWORD_REQUIRED' });
    }
    if (newPassword.length < 4 || newPassword.length > 128) {
      return res.status(400).json({ error: 'WEAK_PASSWORD' });
    }

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) {
      // Return 400 (not 401) so the client keeps the user logged in.
      return res.status(400).json({ error: 'WRONG_PASSWORD' });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.passwordCustomized = true;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    changed = true;

    newToken = jwt.sign(
      { sub: String(user._id), tv: user.tokenVersion },
      config.JWT_SECRET,
      { expiresIn: '365d' }
    );
  }

  if (changed) {
    try {
      await user.save();
    } catch (err) {
      if (err?.code === 11000) {
        return res.status(409).json({ error: 'USERNAME_TAKEN' });
      }
      throw err;
    }
  }

  return res.json({
    user: publicUser(user),
    ...(newToken ? { token: newToken } : {}),
  });
});

export default router;
