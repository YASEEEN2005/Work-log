import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/User.js';

export async function auth(req, res, next) {
  const header = req.headers.authorization;
  const token =
    typeof header === 'string' && header.startsWith('Bearer ')
      ? header.slice(7).trim()
      : '';

  let payload;
  try {
    payload = jwt.verify(token, config.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'LOGIN_REQUIRED' });
  }

  // DB errors must propagate to the central error handler (500), not 401.
  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.tv) {
    return res.status(401).json({ error: 'LOGIN_REQUIRED' });
  }

  req.user = user;
  next();
}
