import express from 'express';
import { auth } from '../middleware/auth.js';
import { Entry } from '../models/Entry.js';
import { SlotRequest } from '../models/SlotRequest.js';
import { User } from '../models/User.js';
import {
  istNow,
  isSunday,
  isValidDate,
  isValidMonth,
  daysInMonth,
} from '../utils/time.js';
import {
  buildDaySlots,
  countStatuses,
  computePercent,
  hasSlotsForDate,
} from '../utils/status.js';

const router = express.Router();

router.get('/daily', auth, async (req, res) => {
  const now = new Date();
  const date =
    typeof req.query.date === 'string' && req.query.date.trim()
      ? req.query.date.trim()
      : istNow(now).date;

  if (!isValidDate(date)) {
    return res.status(400).json({ error: 'INVALID_DATE' });
  }

  const [users, entries, requests] = await Promise.all([
    User.find().sort({ envSlot: 1 }),
    Entry.find({ date }).select('user slot late'),
    SlotRequest.find({ date }).select('user slot type targetHour status'),
  ]);

  const byUser = new Map();
  for (const e of entries) {
    const uid = String(e.user);
    if (!byUser.has(uid)) byUser.set(uid, new Map());
    byUser.get(uid).set(e.slot, e);
  }

  const reqByUser = new Map();
  for (const r of requests) {
    const uid = String(r.user);
    if (!reqByUser.has(uid)) reqByUser.set(uid, new Map());
    reqByUser.get(uid).set(r.slot, r);
  }

  return res.json({
    date,
    serverTime: now.toISOString(),
    users: users.map((u) => {
      const uid = String(u._id);
      const slots = buildDaySlots(
        date,
        u.startDate,
        byUser.get(uid) ?? new Map(),
        now,
        reqByUser.get(uid) ?? new Map()
      );
      return {
        id: uid,
        name: u.name,
        ...countStatuses(slots),
      };
    }),
  });
});

router.get('/monthly', auth, async (req, res) => {
  const now = new Date();
  const today = istNow(now).date;
  const month =
    typeof req.query.month === 'string' && req.query.month.trim()
      ? req.query.month.trim()
      : today.slice(0, 7);

  if (!isValidMonth(month)) {
    return res.status(400).json({ error: 'INVALID_MONTH' });
  }

  const allDates = daysInMonth(month);
  const start = allDates[0];
  const end = allDates[allDates.length - 1];

  const [users, entries, requests] = await Promise.all([
    User.find().sort({ envSlot: 1 }),
    Entry.find({ date: { $gte: start, $lte: end } }).select('user date slot late'),
    SlotRequest.find({ date: { $gte: start, $lte: end } }).select(
      'user date slot type targetHour status'
    ),
  ]);

  const byUserDate = new Map();
  for (const e of entries) {
    const uid = String(e.user);
    if (!byUserDate.has(uid)) byUserDate.set(uid, new Map());
    const userMap = byUserDate.get(uid);
    if (!userMap.has(e.date)) userMap.set(e.date, new Map());
    userMap.get(e.date).set(e.slot, e);
  }

  const reqByUserDate = new Map();
  for (const r of requests) {
    const uid = String(r.user);
    if (!reqByUserDate.has(uid)) reqByUserDate.set(uid, new Map());
    const userMap = reqByUserDate.get(uid);
    if (!userMap.has(r.date)) userMap.set(r.date, new Map());
    userMap.get(r.date).set(r.slot, r);
  }

  return res.json({
    month,
    serverTime: now.toISOString(),
    users: users.map((u) => {
      const uid = String(u._id);
      const userMap = byUserDate.get(uid) ?? new Map();
      const userReqMap = reqByUserDate.get(uid) ?? new Map();
      const totals = {
        onTime: 0,
        late: 0,
        missed: 0,
        leave: 0,
        open: 0,
        upcoming: 0,
      };
      const days = [];

      for (const date of allDates) {
        if (date > today) continue;
        if (isSunday(date)) continue;
        if (!hasSlotsForDate(date, u.startDate)) continue;

        const slots = buildDaySlots(
          date,
          u.startDate,
          userMap.get(date) ?? new Map(),
          now,
          userReqMap.get(date) ?? new Map()
        );
        const dayStats = countStatuses(slots);
        totals.onTime += dayStats.onTime;
        totals.late += dayStats.late;
        totals.missed += dayStats.missed;
        totals.leave += dayStats.leave;
        totals.open += dayStats.open;
        totals.upcoming += dayStats.upcoming;
        days.push({ date, ...dayStats });
      }

      return {
        id: uid,
        name: u.name,
        totals,
        percent: computePercent(totals.onTime, totals.late, totals.missed),
        days,
      };
    }),
  });
});

export default router;
