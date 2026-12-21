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

export default router;
