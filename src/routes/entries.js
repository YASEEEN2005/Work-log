import express from 'express';
import mongoose from 'mongoose';
import { auth } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';
import { Entry } from '../models/Entry.js';
import { SlotRequest } from '../models/SlotRequest.js';
import { User } from '../models/User.js';
import {
  istNow,
  isSunday,
  isValidDate,
  slotWindow,
  isLate,
} from '../utils/time.js';
import { buildDaySlots, serializeEntry } from '../utils/status.js';
import { uploadImages, deleteUploadedKeys } from '../utils/storage.js';

const router = express.Router();

router.get('/', auth, async (req, res) => {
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
    Entry.find({ date }).select('-history'),
    SlotRequest.find({ date })
      .populate('user', 'name')
      .populate('reviewedBy', 'name'),
  ]);

  const byUser = new Map();
  for (const e of entries) {
    const uid = String(e.user);
    if (!byUser.has(uid)) byUser.set(uid, new Map());
    byUser.get(uid).set(e.slot, e);
  }

  const reqByUser = new Map();
  for (const r of requests) {
    const uid = String(r.user?._id ?? r.user);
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
        slots,
      };
    }),
  });
});

router.post('/', auth, upload.array('images', 4), async (req, res) => {
  const now = new Date();
  const { date } = istNow(now); // never accept a date from the client
  const rawSlot = req.body?.slot;
  const slot =
    rawSlot !== undefined && rawSlot !== null && String(rawSlot).trim() !== ''
      ? Number(rawSlot)
      : NaN;
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';

  if (
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot > 4 ||
    !text ||
    text.length > 2000
  ) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  if (isSunday(date) || (req.user.startDate && date < req.user.startDate)) {
    return res.status(403).json({ error: 'SLOT_CLOSED' });
  }

  const slotReq = await SlotRequest.findOne({ user: req.user._id, date, slot });
  if (slotReq && slotReq.type === 'LEAVE' && slotReq.status === 'APPROVED') {
    return res.status(403).json({ error: 'ON_LEAVE' });
  }

  const overrideHour =
    slotReq &&
    slotReq.type === 'SWITCH' &&
    slotReq.status === 'APPROVED' &&
    Number.isInteger(slotReq.targetHour)
      ? slotReq.targetHour
      : null;

  if (slotWindow(date, slot, now, overrideHour) !== 'OPEN') {
    return res.status(403).json({ error: 'SLOT_CLOSED' });
  }

  if (await Entry.exists({ user: req.user._id, date, slot })) {
    return res.status(409).json({ error: 'ALREADY_SUBMITTED' });
  }

  const images = await uploadImages(req.files);
  try {
    const entry = await Entry.create({
      user: req.user._id,
      date,
      slot,
      text,
      images,
      late: isLate(slot, now, overrideHour),
    });
    return res.status(201).json(serializeEntry(entry));
  } catch (err) {
    if (images.length > 0) {
      await deleteUploadedKeys(images.map((i) => i.key));
    }
    throw err;
  }
});

router.patch('/:id', auth, upload.array('images', 4), async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }

  const entry = await Entry.findOne({ _id: req.params.id, user: req.user._id });
  if (!entry) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }

  const now = new Date();
  if (entry.date !== istNow(now).date) {
    return res.status(403).json({ error: 'EDIT_CLOSED' });
  }

  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  let keep;
  try {
    const parsed = JSON.parse(req.body?.keepKeys ?? '[]');
    if (!Array.isArray(parsed) || !parsed.every((k) => typeof k === 'string')) {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }
    keep = parsed;
  } catch {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  const kept = entry.images.filter((i) => keep.includes(i.key));
  if (!text || text.length > 2000 || kept.length + (req.files?.length ?? 0) > 4) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  const added = await uploadImages(req.files);
  entry.history.push({
    text: entry.text,
    images: entry.images,
    replacedAt: now,
  });
  entry.set({
    text,
    images: [...kept, ...added],
    editedAt: now,
  });
  await entry.save();

  return res.json(serializeEntry(entry));
});

export default router;
