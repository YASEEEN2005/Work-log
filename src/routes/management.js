import express from 'express';
import mongoose from 'mongoose';
import { auth } from '../middleware/auth.js';
import { uploadInvoice } from '../middleware/upload.js';
import { Lead } from '../models/Lead.js';
import { Client } from '../models/Client.js';
import { GeneratedDocument } from '../models/GeneratedDocument.js';
import { encryptSecret, decryptSecret } from '../utils/crypto.js';
import { uploadImages, deleteUploadedKeys } from '../utils/storage.js';
import { istNow, isValidDate, isValidTime } from '../utils/time.js';

const router = express.Router();

const LEAD_STATUSES = ['NEW', 'CONTACTED', 'FOLLOW_UP', 'WON', 'LOST'];
const CLIENT_STATUSES = ['ACTIVE', 'ON_HOLD', 'COMPLETED'];

function serializeLead(l) {
  return {
    id: String(l._id),
    name: l.name,
    phone: l.phone ?? '',
    email: l.email ?? '',
    business: l.business ?? '',
    service: l.service ?? '',
    source: l.source ?? '',
    estimatedBudget: Number(l.estimatedBudget ?? 0),
    status: l.status,
    followUpDate: l.followUpDate ?? '',
    followUpTime: l.followUpTime ?? '',
    notes: l.notes ?? '',
    convertedClientId: l.convertedClientId ? String(l.convertedClientId) : null,
    createdAt: l.createdAt ? new Date(l.createdAt).toISOString() : null,
    updatedAt: l.updatedAt ? new Date(l.updatedAt).toISOString() : null,
  };
}

function serializeClient(c) {
  const payments = (c.payments ?? []).map((p) => ({
    id: String(p._id),
    amount: Number(p.amount ?? 0),
    date: p.date,
    method: p.method ?? 'UPI',
    note: p.note ?? '',
    recordedBy: p.recordedBy ?? '',
    recordedAt: p.recordedAt ? new Date(p.recordedAt).toISOString() : null,
  }));
  const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
  const totalCost = Number(c.totalCost ?? 0);

  return {
    id: String(c._id),
    leadId: c.leadId ? String(c.leadId) : null,
    name: c.name,
    phone: c.phone ?? '',
    email: c.email ?? '',
    business: c.business ?? '',
    projectTitle: c.projectTitle ?? '',
    status: c.status,
    totalCost,
    totalPaid,
    balance: Math.max(totalCost - totalPaid, 0),
    payments,
    domainName: c.domainName ?? '',
    domainPurchaseEmail: c.domainPurchaseEmail ?? '',
    domainEmailPassword: decryptSecret(c.domainEmailPasswordEnc),
    hostingProvider: c.hostingProvider ?? '',
    handoverMessage: c.handoverMessage ?? '',
    handoverNotes: c.handoverNotes ?? '',
    completedAt: c.completedAt ? new Date(c.completedAt).toISOString() : null,
    updates: (c.updates ?? [])
      .map((u) => ({
        id: String(u._id),
        text: u.text,
        createdBy: u.createdBy ?? '',
        createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : null,
      }))
      .reverse(),
    invoices: (c.invoices ?? []).map((inv) => ({
      key: inv.key,
      url: inv.url,
      fileName: inv.fileName,
      mimeType: inv.mimeType,
      category: inv.category ?? 'FINAL',
      uploadedBy: inv.uploadedBy ?? '',
      uploadedAt: inv.uploadedAt ? new Date(inv.uploadedAt).toISOString() : null,
    })),
    notes: c.notes ?? '',
    createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : null,
    updatedAt: c.updatedAt ? new Date(c.updatedAt).toISOString() : null,
  };
}

function parseNonNegNumber(val, fallback = 0) {
  if (val === undefined || val === null || String(val).trim() === '') {
    return fallback;
  }
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

// ─── SUMMARY ────────────────────────────────────────────────────────────────
router.get('/summary', auth, async (req, res) => {
  const todayIst = istNow().date;
  const [leads, clients] = await Promise.all([
    Lead.find()
      .select(
        'name phone email business service source estimatedBudget status followUpDate followUpTime notes convertedClientId createdAt updatedAt'
      )
      .lean(),
    Client.find().select('status totalCost payments').lean(),
  ]);

  const leadsByStatus = { NEW: 0, CONTACTED: 0, FOLLOW_UP: 0, WON: 0, LOST: 0 };
  const todayFollowUpsRaw = [];
  let overdueFollowUpsCount = 0;

  for (const l of leads) {
    if (l.status in leadsByStatus) leadsByStatus[l.status]++;
    const isOngoing = l.status !== 'WON' && l.status !== 'LOST';
    if (isOngoing && l.followUpDate) {
      if (l.followUpDate === todayIst) {
        todayFollowUpsRaw.push(l);
      } else if (l.followUpDate < todayIst) {
        overdueFollowUpsCount++;
      }
    }
  }

  todayFollowUpsRaw.sort((a, b) => {
    const ta = a.followUpTime || '99:99';
    const tb = b.followUpTime || '99:99';
    return ta.localeCompare(tb);
  });

  const activeLeadsCount =
    leadsByStatus.NEW + leadsByStatus.CONTACTED + leadsByStatus.FOLLOW_UP;

  let activeClients = 0;
  let onHoldClients = 0;
  let completedClients = 0;
  let totalCost = 0;
  let totalPaid = 0;

  for (const c of clients) {
    if (c.status === 'ACTIVE') activeClients++;
    else if (c.status === 'ON_HOLD') onHoldClients++;
    else if (c.status === 'COMPLETED') completedClients++;
    totalCost += Number(c.totalCost ?? 0);
    for (const p of c.payments ?? []) {
      totalPaid += Number(p.amount ?? 0);
    }
  }

  return res.json({
    todayDate: todayIst,
    totalLeads: leads.length,
    activeLeadsCount,
    leadsByStatus,
    todayFollowUpsCount: todayFollowUpsRaw.length,
    overdueFollowUpsCount,
    todayFollowUps: todayFollowUpsRaw.map(serializeLead),
    totalClients: clients.length,
    activeClients,
    onHoldClients,
    completedClients,
    totalCost,
    totalPaid,
    totalPending: Math.max(totalCost - totalPaid, 0),
  });
});

// ─── LEADS ──────────────────────────────────────────────────────────────────
router.get('/leads', auth, async (req, res) => {
  const filter = {};
  if (typeof req.query.status === 'string' && req.query.status.trim()) {
    const s = req.query.status.trim().toUpperCase();
    if (!LEAD_STATUSES.includes(s)) {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }
    filter.status = s;
  }
  const leads = await Lead.find(filter).sort({ createdAt: -1 });
  return res.json({ leads: leads.map(serializeLead) });
});

router.post('/leads', auth, async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 100) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }
  const estimatedBudget = parseNonNegNumber(req.body?.estimatedBudget, 0);
  if (estimatedBudget === null) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }
  const status =
    typeof req.body?.status === 'string' &&
    LEAD_STATUSES.includes(req.body.status.toUpperCase())
      ? req.body.status.toUpperCase()
      : 'NEW';
  const followUpDate =
    typeof req.body?.followUpDate === 'string'
      ? req.body.followUpDate.trim()
      : '';
  if (followUpDate && !isValidDate(followUpDate)) {
    return res.status(400).json({ error: 'INVALID_DATE' });
  }
  const followUpTime =
    typeof req.body?.followUpTime === 'string'
      ? req.body.followUpTime.trim()
      : '';
  if (followUpTime && !isValidTime(followUpTime)) {
    return res.status(400).json({ error: 'INVALID_TIME' });
  }

  const lead = await Lead.create({
    name,
    phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : '',
    email: typeof req.body?.email === 'string' ? req.body.email.trim() : '',
    business:
      typeof req.body?.business === 'string' ? req.body.business.trim() : '',
    service:
      typeof req.body?.service === 'string' ? req.body.service.trim() : '',
    source: typeof req.body?.source === 'string' ? req.body.source.trim() : '',
    estimatedBudget,
    status,
    followUpDate,
    followUpTime,
    notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : '',
    createdBy: req.user._id,
  });

  return res.status(201).json(serializeLead(lead));
});

router.patch('/leads/:id', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const lead = await Lead.findById(req.params.id);
  if (!lead) return res.status(404).json({ error: 'NOT_FOUND' });

  for (const field of ['name', 'phone', 'email', 'business', 'service', 'source', 'notes']) {
    if (req.body?.[field] !== undefined) {
      const val =
        typeof req.body[field] === 'string' ? req.body[field].trim() : '';
      if (field === 'name' && (!val || val.length > 100)) {
        return res.status(400).json({ error: 'INVALID_INPUT' });
      }
      lead[field] = val;
    }
  }
  if (req.body?.estimatedBudget !== undefined) {
    const budget = parseNonNegNumber(req.body.estimatedBudget, 0);
    if (budget === null) return res.status(400).json({ error: 'INVALID_INPUT' });
    lead.estimatedBudget = budget;
  }
  if (req.body?.status !== undefined) {
    const s =
      typeof req.body.status === 'string'
        ? req.body.status.trim().toUpperCase()
        : '';
    if (!LEAD_STATUSES.includes(s)) {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }
    lead.status = s;
  }
  if (req.body?.followUpDate !== undefined) {
    const d =
      typeof req.body.followUpDate === 'string'
        ? req.body.followUpDate.trim()
        : '';
    if (d && !isValidDate(d)) {
      return res.status(400).json({ error: 'INVALID_DATE' });
    }
    lead.followUpDate = d;
  }
  if (req.body?.followUpTime !== undefined) {
    const t =
      typeof req.body.followUpTime === 'string'
        ? req.body.followUpTime.trim()
        : '';
    if (t && !isValidTime(t)) {
      return res.status(400).json({ error: 'INVALID_TIME' });
    }
    lead.followUpTime = t;
  }

  await lead.save();
  return res.json(serializeLead(lead));
});

router.delete('/leads/:id', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const deleted = await Lead.findByIdAndDelete(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'NOT_FOUND' });
  return res.json({ ok: true });
});

router.post('/leads/:id/convert', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const lead = await Lead.findById(req.params.id);
  if (!lead) return res.status(404).json({ error: 'NOT_FOUND' });
  if (lead.convertedClientId) {
    return res.status(409).json({ error: 'ALREADY_CONVERTED' });
  }

  const totalCost = parseNonNegNumber(
    req.body?.totalCost ?? lead.estimatedBudget,
    0
  );
  const advanceAmount = parseNonNegNumber(req.body?.advanceAmount, 0);
  if (totalCost === null || advanceAmount === null) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  const payments = [];
  if (advanceAmount > 0) {
    payments.push({
      amount: advanceAmount,
      date: istNow().date,
      method:
        typeof req.body?.advanceMethod === 'string' &&
        req.body.advanceMethod.trim()
          ? req.body.advanceMethod.trim()
          : 'UPI',
      note:
        typeof req.body?.advanceNote === 'string' &&
        req.body.advanceNote.trim()
          ? req.body.advanceNote.trim()
          : 'Advance payment',
      recordedBy: req.user.name,
      recordedAt: new Date(),
    });
  }

  const projectTitle =
    typeof req.body?.projectTitle === 'string' && req.body.projectTitle.trim()
      ? req.body.projectTitle.trim()
      : lead.service || lead.business || '';

  const client = await Client.create({
    leadId: lead._id,
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    business: lead.business,
    projectTitle,
    status: 'ACTIVE',
    totalCost,
    payments,
    notes:
      typeof req.body?.notes === 'string' ? req.body.notes.trim() : lead.notes,
    updates: [
      {
        text: 'Converted from lead to client.',
        createdBy: req.user.name,
        createdAt: new Date(),
      },
    ],
    createdBy: req.user._id,
  });

  lead.status = 'WON';
  lead.convertedClientId = client._id;
  await lead.save();

  return res.status(201).json({
    lead: serializeLead(lead),
    client: serializeClient(client),
  });
});

// ─── CLIENTS ────────────────────────────────────────────────────────────────
router.get('/clients', auth, async (req, res) => {
  const filter = {};
  if (typeof req.query.status === 'string' && req.query.status.trim()) {
    const s = req.query.status.trim().toUpperCase();
    if (!CLIENT_STATUSES.includes(s)) {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }
    filter.status = s;
  }
  const clients = await Client.find(filter).sort({ createdAt: -1 });
  return res.json({ clients: clients.map(serializeClient) });
});

router.get('/clients/:id', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const client = await Client.findById(req.params.id);
  if (!client) return res.status(404).json({ error: 'NOT_FOUND' });
  return res.json(serializeClient(client));
});

router.post('/clients', auth, async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 100) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }
  const totalCost = parseNonNegNumber(req.body?.totalCost, 0);
  const advanceAmount = parseNonNegNumber(req.body?.advanceAmount, 0);
  if (totalCost === null || advanceAmount === null) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }
  const status =
    typeof req.body?.status === 'string' &&
    CLIENT_STATUSES.includes(req.body.status.toUpperCase())
      ? req.body.status.toUpperCase()
      : 'ACTIVE';

  const payments = [];
  if (advanceAmount > 0) {
    payments.push({
      amount: advanceAmount,
      date: istNow().date,
      method:
        typeof req.body?.advanceMethod === 'string' &&
        req.body.advanceMethod.trim()
          ? req.body.advanceMethod.trim()
          : 'UPI',
      note: 'Advance payment',
      recordedBy: req.user.name,
      recordedAt: new Date(),
    });
  }

  const client = await Client.create({
    name,
    phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : '',
    email: typeof req.body?.email === 'string' ? req.body.email.trim() : '',
    business:
      typeof req.body?.business === 'string' ? req.body.business.trim() : '',
    projectTitle:
      typeof req.body?.projectTitle === 'string'
        ? req.body.projectTitle.trim()
        : '',
    status,
    totalCost,
    payments,
    domainName:
      typeof req.body?.domainName === 'string'
        ? req.body.domainName.trim()
        : '',
    domainPurchaseEmail:
      typeof req.body?.domainPurchaseEmail === 'string'
        ? req.body.domainPurchaseEmail.trim()
        : '',
    domainEmailPasswordEnc:
      typeof req.body?.domainEmailPassword === 'string' &&
      req.body.domainEmailPassword.length > 0
        ? encryptSecret(req.body.domainEmailPassword)
        : '',
    hostingProvider:
      typeof req.body?.hostingProvider === 'string'
        ? req.body.hostingProvider.trim()
        : '',
    handoverMessage:
      typeof req.body?.handoverMessage === 'string'
        ? req.body.handoverMessage.trim()
        : '',
    handoverNotes:
      typeof req.body?.handoverNotes === 'string'
        ? req.body.handoverNotes.trim()
        : '',
    completedAt: status === 'COMPLETED' ? new Date() : null,
    notes: typeof req.body?.notes === 'string' ? req.body.notes.trim() : '',
    createdBy: req.user._id,
  });

  return res.status(201).json(serializeClient(client));
});

router.patch('/clients/:id', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const client = await Client.findById(req.params.id);
  if (!client) return res.status(404).json({ error: 'NOT_FOUND' });

  for (const field of [
    'name',
    'phone',
    'email',
    'business',
    'projectTitle',
    'domainName',
    'domainPurchaseEmail',
    'hostingProvider',
    'handoverMessage',
    'handoverNotes',
    'notes',
  ]) {
    if (req.body?.[field] !== undefined) {
      const val =
        typeof req.body[field] === 'string' ? req.body[field].trim() : '';
      if (field === 'name' && (!val || val.length > 100)) {
        return res.status(400).json({ error: 'INVALID_INPUT' });
      }
      client[field] = val;
    }
  }

  if (req.body?.domainEmailPassword !== undefined) {
    const raw =
      typeof req.body.domainEmailPassword === 'string'
        ? req.body.domainEmailPassword
        : '';
    client.domainEmailPasswordEnc = raw ? encryptSecret(raw) : '';
  }

  if (req.body?.totalCost !== undefined) {
    const cost = parseNonNegNumber(req.body.totalCost, 0);
    if (cost === null) return res.status(400).json({ error: 'INVALID_INPUT' });
    client.totalCost = cost;
  }

  if (req.body?.status !== undefined) {
    const s =
      typeof req.body.status === 'string'
        ? req.body.status.trim().toUpperCase()
        : '';
    if (!CLIENT_STATUSES.includes(s)) {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }
    if (s === 'COMPLETED' && client.status !== 'COMPLETED') {
      client.completedAt = new Date();
    } else if (s !== 'COMPLETED') {
      client.completedAt = null;
    }
    client.status = s;
  }

  await client.save();
  return res.json(serializeClient(client));
});

router.delete('/clients/:id', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const client = await Client.findByIdAndDelete(req.params.id);
  if (!client) return res.status(404).json({ error: 'NOT_FOUND' });

  const linkedDocs = await GeneratedDocument.find({ clientId: client._id });
  const keySet = new Set(
    (client.invoices ?? []).map((i) => i.key).filter(Boolean)
  );
  for (const d of linkedDocs) {
    if (d.pdfKey) keySet.add(d.pdfKey);
    if (d.customUpiQrKey) keySet.add(d.customUpiQrKey);
  }
  if (linkedDocs.length > 0) {
    await GeneratedDocument.deleteMany({ clientId: client._id });
  }
  if (keySet.size > 0) {
    await deleteUploadedKeys([...keySet]);
  }
  return res.json({ ok: true });
});

// ─── PAYMENTS ───────────────────────────────────────────────────────────────
router.post('/clients/:id/payments', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const client = await Client.findById(req.params.id);
  if (!client) return res.status(404).json({ error: 'NOT_FOUND' });

  const amount = parseNonNegNumber(req.body?.amount, null);
  if (amount === null || amount <= 0) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }
  const date =
    typeof req.body?.date === 'string' && req.body.date.trim()
      ? req.body.date.trim()
      : istNow().date;
  if (!isValidDate(date)) {
    return res.status(400).json({ error: 'INVALID_DATE' });
  }

  client.payments.push({
    amount,
    date,
    method:
      typeof req.body?.method === 'string' && req.body.method.trim()
        ? req.body.method.trim()
        : 'UPI',
    note: typeof req.body?.note === 'string' ? req.body.note.trim() : '',
    recordedBy: req.user.name,
    recordedAt: new Date(),
  });
  await client.save();
  return res.status(201).json(serializeClient(client));
});

router.delete('/clients/:id/payments/:paymentId', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const client = await Client.findById(req.params.id);
  if (!client) return res.status(404).json({ error: 'NOT_FOUND' });

  client.payments = client.payments.filter(
    (p) => String(p._id) !== req.params.paymentId
  );
  await client.save();
  return res.json(serializeClient(client));
});

// ─── UPDATES ────────────────────────────────────────────────────────────────
router.post('/clients/:id/updates', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const client = await Client.findById(req.params.id);
  if (!client) return res.status(404).json({ error: 'NOT_FOUND' });

  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 2000) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  client.updates.push({
    text,
    createdBy: req.user.name,
    createdAt: new Date(),
  });
  await client.save();
  return res.status(201).json(serializeClient(client));
});

// ─── INVOICES ───────────────────────────────────────────────────────────────
router.post(
  '/clients/:id/invoices',
  auth,
  uploadInvoice.single('file'),
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: 'NOT_FOUND' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'INVALID_INPUT' });
    }
    const client = await Client.findById(req.params.id);
    if (!client) return res.status(404).json({ error: 'NOT_FOUND' });

    const rawCategory =
      typeof req.body?.category === 'string'
        ? req.body.category.trim().toUpperCase()
        : 'FINAL';
    const category = ['FINAL', 'ADVANCE', 'OTHER'].includes(rawCategory)
      ? rawCategory
      : 'FINAL';

    const uploaded = await uploadImages([req.file]);
    const item = uploaded[0];
    client.invoices.push({
      key: item.key,
      url: item.url,
      fileName: req.file.originalname || 'invoice',
      mimeType: req.file.mimetype,
      category,
      uploadedBy: req.user.name,
      uploadedAt: new Date(),
    });
    await client.save();
    return res.status(201).json(serializeClient(client));
  }
);

router.delete('/clients/:id/invoices/:key', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const client = await Client.findById(req.params.id);
  if (!client) return res.status(404).json({ error: 'NOT_FOUND' });

  const key = req.params.key;
  const exists = client.invoices.some((inv) => inv.key === key);
  if (!exists) return res.status(404).json({ error: 'NOT_FOUND' });

  client.invoices = client.invoices.filter((inv) => inv.key !== key);
  await client.save();
  await deleteUploadedKeys([key]);
  return res.json(serializeClient(client));
});

export default router;
