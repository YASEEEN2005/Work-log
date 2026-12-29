import express from 'express';
import mongoose from 'mongoose';
import { auth } from '../middleware/auth.js';
import { Entry } from '../models/Entry.js';
import { SlotRequest } from '../models/SlotRequest.js';
import {
  SLOTS,
  istNow,
  isSunday,
  isValidDate,
  slotWindow,
} from '../utils/time.js';
import { getEffectiveHour, serializeRequest } from '../utils/status.js';

const router = express.Router();

router.get('/', auth, async (req, res) => {
  const filter = {};
  if (typeof req.query.date === 'string' && req.query.date.trim()) {
    const date = req.query.date.trim();
    if (!isValidDate(date)) {
      return res.status(400).json({ error: 'INVALID_DATE' });
    }
    filter.date = date;
  }

  const docs = await SlotRequest.find(filter)
    .populate('user', 'name')
    .populate('reviewedBy', 'name')
    .sort({ createdAt: -1 })
    .limit(100);

  const myId = String(req.user._id);
  const all = docs.map(serializeRequest);
  const pendingForMe = all.filter(
    (r) => r.type === 'LEAVE' && r.status === 'PENDING' && r.user !== myId
  );
  const mine = all.filter((r) => r.user === myId);

  return res.json({ pendingForMe, mine, all });
});

router.post('/leave', auth, async (req, res) => {
  const now = new Date();
  const today = istNow(now).date;
  const date =
    typeof req.body?.date === 'string' && req.body.date.trim()
      ? req.body.date.trim()
      : today;
  const rawSlot = req.body?.slot;
  const slot =
    rawSlot !== undefined && rawSlot !== null && String(rawSlot).trim() !== ''
      ? Number(rawSlot)
      : NaN;
  const reason =
    typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

  if (
    !isValidDate(date) ||
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot > 4 ||
    reason.length > 500
  ) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  if (isSunday(date) || (req.user.startDate && date < req.user.startDate)) {
    return res.status(403).json({ error: 'SLOT_CLOSED' });
  }
  if (date < today) {
    return res.status(403).json({ error: 'SLOT_CLOSED' });
  }

  if (await Entry.exists({ user: req.user._id, date, slot })) {
    return res.status(409).json({ error: 'ALREADY_SUBMITTED' });
  }

  const existing = await SlotRequest.findOne({
    user: req.user._id,
    date,
    slot,
  });

  if (existing) {
    if (existing.type === 'LEAVE' && existing.status === 'APPROVED') {
      return res.status(409).json({ error: 'ALREADY_ON_LEAVE' });
    }
    if (existing.type === 'LEAVE' && existing.status === 'PENDING') {
      return res.status(409).json({ error: 'ALREADY_REQUESTED' });
    }
    existing.set({
      type: 'LEAVE',
      targetHour: null,
      reason,
      status: 'PENDING',
      reviewedBy: null,
      reviewedAt: null,
    });
    await existing.save();
    await existing.populate('user', 'name');
    return res.status(201).json(serializeRequest(existing));
  }

  const created = await SlotRequest.create({
    user: req.user._id,
    date,
    slot,
    type: 'LEAVE',
    targetHour: null,
    reason,
    status: 'PENDING',
  });
  await created.populate('user', 'name');
  return res.status(201).json(serializeRequest(created));
});

router.post('/switch', auth, async (req, res) => {
  const now = new Date();
  const ist = istNow(now);
  const date =
    typeof req.body?.date === 'string' && req.body.date.trim()
      ? req.body.date.trim()
      : ist.date;
  const rawSlot = req.body?.slot;
  const slot =
    rawSlot !== undefined && rawSlot !== null && String(rawSlot).trim() !== ''
      ? Number(rawSlot)
      : NaN;
  const rawTarget = req.body?.targetHour;
  const targetHour =
    rawTarget !== undefined &&
    rawTarget !== null &&
    String(rawTarget).trim() !== ''
      ? Number(rawTarget)
      : NaN;
  const reason =
    typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

  if (
    !isValidDate(date) ||
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot > 4 ||
    !Number.isInteger(targetHour) ||
    targetHour < 0 ||
    targetHour > 22 ||
    reason.length > 500
  ) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  if (targetHour === SLOTS[slot]) {
    return res.status(400).json({ error: 'INVALID_TARGET_HOUR' });
  }
  if (isSunday(date) || (req.user.startDate && date < req.user.startDate)) {
    return res.status(403).json({ error: 'SLOT_CLOSED' });
  }
  if (date < ist.date) {
    return res.status(403).json({ error: 'SLOT_CLOSED' });
  }

  if (await Entry.exists({ user: req.user._id, date, slot })) {
    return res.status(409).json({ error: 'ALREADY_SUBMITTED' });
  }

  const dayRequests = await SlotRequest.find({ user: req.user._id, date });
  const existing = dayRequests.find((r) => r.slot === slot) ?? null;

  if (existing && existing.type === 'LEAVE' && existing.status === 'APPROVED') {
    return res.status(409).json({ error: 'ALREADY_ON_LEAVE' });
  }

  // Must switch before the current effective slot closes (cannot rescue a missed slot)
  const currentEffectiveHour = getEffectiveHour(slot, existing);
  if (slotWindow(date, slot, now, currentEffectiveHour) === 'MISSED') {
    return res.status(403).json({ error: 'SLOT_CLOSED' });
  }

  // Target hour window must not have already ended on today
  if (date === ist.date && Math.min((targetHour + 2) * 60, 1440) <= ist.minutes) {
    return res.status(400).json({ error: 'TARGET_HOUR_PASSED' });
  }

  // Avoid colliding with another active slot hour for this user on the same date
  const usedHours = new Set();
  for (let s = 0; s < SLOTS.length; s++) {
    if (s === slot) continue;
    const reqForS = dayRequests.find((r) => r.slot === s) ?? null;
    if (reqForS && reqForS.type === 'LEAVE' && reqForS.status === 'APPROVED') {
      continue;
    }
    usedHours.add(getEffectiveHour(s, reqForS));
  }
  if (usedHours.has(targetHour)) {
    return res.status(409).json({ error: 'TARGET_HOUR_CONFLICT' });
  }

  let saved;
  if (existing) {
    existing.set({
      type: 'SWITCH',
      targetHour,
      reason,
      status: 'APPROVED',
      reviewedBy: null,
      reviewedAt: now,
    });
    saved = await existing.save();
  } else {
    saved = await SlotRequest.create({
      user: req.user._id,
      date,
      slot,
      type: 'SWITCH',
      targetHour,
      reason,
      status: 'APPROVED',
      reviewedBy: null,
      reviewedAt: now,
    });
  }

  await saved.populate('user', 'name');
  return res.status(201).json(serializeRequest(saved));
});

router.patch('/:id/review', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }

  const action =
    typeof req.body?.action === 'string' ? req.body.action.toUpperCase() : '';
  if (action !== 'APPROVE' && action !== 'REJECT') {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  const request = await SlotRequest.findById(req.params.id);
  if (!request) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  if (String(request.user) === String(req.user._id)) {
    return res.status(403).json({ error: 'CANNOT_REVIEW_OWN' });
  }
  if (request.type !== 'LEAVE' || request.status !== 'PENDING') {
    return res.status(400).json({ error: 'INVALID_REQUEST_STATE' });
  }

  request.set({
    status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
    reviewedBy: req.user._id,
    reviewedAt: new Date(),
  });
  await request.save();
  await request.populate('user', 'name');
  await request.populate('reviewedBy', 'name');

  return res.json(serializeRequest(request));
});

export default router;
