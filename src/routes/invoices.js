import express from 'express';
import mongoose from 'mongoose';
import { auth } from '../middleware/auth.js';
import { upload, uploadInvoiceWithQr } from '../middleware/upload.js';
import { Client } from '../models/Client.js';
import { InvoiceSettings } from '../models/InvoiceSettings.js';
import { GeneratedDocument } from '../models/GeneratedDocument.js';
import { uploadImages, deleteUploadedKeys } from '../utils/storage.js';
import { istNow } from '../utils/time.js';

const router = express.Router();

async function getOrCreateSettings() {
  let s = await InvoiceSettings.findOne({ key: 'default' });
  if (!s) {
    s = await InvoiceSettings.create({ key: 'default' });
  }
  return s;
}

function serializeSettings(s) {
  return {
    name: s.name,
    tagline: s.tagline,
    subtitle: s.subtitle,
    addressLine1: s.addressLine1,
    addressLine2: s.addressLine2,
    phone: s.phone,
    email: s.email,
    website: s.website,
    accountName: s.accountName,
    bank: s.bank,
    accountNo: s.accountNo,
    ifsc: s.ifsc,
    upiId: s.upiId,
    upiQrUrl: s.upiQrUrl ?? '',
    defaultGst: s.defaultGst,
    defaultDueDays: s.defaultDueDays,
    invoicePrefix: s.invoicePrefix,
    nextInvoiceNumber: s.nextInvoiceNumber,
    estimatePrefix: s.estimatePrefix,
    nextEstimateNumber: s.nextEstimateNumber,
    stageAdvancePercent: s.stageAdvancePercent,
    stageSecondPercent: s.stageSecondPercent,
    stageThirdPercent: s.stageThirdPercent,
    defaultTerms: s.defaultTerms ?? [],
  };
}

function serializeDoc(d) {
  return {
    id: String(d._id),
    kind: d.kind,
    number: d.number,
    clientId: d.clientId ? String(d.clientId) : null,
    clientName: d.clientName,
    clientAttn: d.clientAttn ?? '',
    clientAddress1: d.clientAddress1 ?? '',
    clientAddress2: d.clientAddress2 ?? '',
    clientPhone: d.clientPhone ?? '',
    clientEmail: d.clientEmail ?? '',
    clientGstin: d.clientGstin ?? '',
    projectTitle: d.projectTitle,
    projectRefCode: d.projectRefCode ?? '',
    stage: d.stage ?? null,
    stagePercent: d.stagePercent ?? null,
    issueDateEpochMs: d.issueDateEpochMs,
    dueDateEpochMs: d.dueDateEpochMs,
    receivedOnEpochMs: d.receivedOnEpochMs ?? null,
    status: d.status,
    method: d.method,
    upiApp: d.upiApp ?? null,
    items: (d.items ?? []).map((i) => ({
      description: i.description,
      subDescription: i.subDescription ?? '',
      qty: i.qty,
      ratePaise: i.ratePaise,
    })),
    subtotalPaise: d.subtotalPaise,
    discountPaise: d.discountPaise,
    gstPercent: d.gstPercent,
    gstPaise: d.gstPaise,
    grandTotalPaise: d.grandTotalPaise,
    previouslyPaidPaise: d.previouslyPaidPaise,
    previousPayments: (d.previousPayments ?? []).map((p) => ({
      label: p.label,
      date: p.date ?? '',
      amountPaise: p.amountPaise,
      method: p.method ?? '',
    })),
    payAmountPaise: d.payAmountPaise,
    balanceAfterPaise: d.balanceAfterPaise,
    templateId: d.templateId,
    showDueDate: d.showDueDate !== false,
    showTagline: d.showTagline !== false,
    showProjectRef: d.showProjectRef !== false,
    showGstin: d.showGstin !== false,
    showPaymentDetails: d.showPaymentDetails !== false,
    showUpiQr: Boolean(d.showUpiQr),
    customUpiQrUrl: d.customUpiQrUrl ?? '',
    showNotes: d.showNotes !== false,
    showTerms: d.showTerms !== false,
    notes: d.notes ?? '',
    terms: d.terms ?? [],
    pdfKey: d.pdfKey ?? '',
    pdfUrl: d.pdfUrl ?? '',
    fileName: d.fileName ?? '',
    paymentSynced: Boolean(d.paymentSynced),
    createdBy: d.createdBy ?? '',
    createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : null,
  };
}

function methodLabel(m, upiApp) {
  switch (m) {
    case 'bank':
      return 'Bank';
    case 'card':
      return 'Card';
    case 'cash':
      return 'Cash';
    default: {
      const app = String(upiApp ?? '').toLowerCase();
      if (app === 'gpay') return 'UPI · GPay';
      if (app === 'phonepe') return 'UPI · PhonePe';
      if (app === 'paytm') return 'UPI · Paytm';
      return 'UPI';
    }
  }
}

// ─── SETTINGS ───────────────────────────────────────────────────────────────
router.get('/settings', auth, async (req, res) => {
  const settings = await getOrCreateSettings();
  return res.json(serializeSettings(settings));
});

router.patch('/settings', auth, async (req, res) => {
  const s = await getOrCreateSettings();
  const strFields = [
    'name',
    'tagline',
    'subtitle',
    'addressLine1',
    'addressLine2',
    'phone',
    'email',
    'website',
    'accountName',
    'bank',
    'accountNo',
    'ifsc',
    'upiId',
    'invoicePrefix',
    'estimatePrefix',
  ];
  for (const f of strFields) {
    if (typeof req.body?.[f] === 'string') {
      s[f] = req.body[f].trim();
    }
  }
  const numFields = [
    ['defaultGst', 0, 100],
    ['defaultDueDays', 0, 365],
    ['nextInvoiceNumber', 1, 999999],
    ['nextEstimateNumber', 1, 999999],
    ['stageAdvancePercent', 1, 100],
    ['stageSecondPercent', 1, 100],
    ['stageThirdPercent', 1, 100],
  ];
  for (const [f, min, max] of numFields) {
    if (req.body?.[f] !== undefined) {
      const n = Number(req.body[f]);
      if (!Number.isInteger(n) || n < min || n > max) {
        return res.status(400).json({ error: 'INVALID_INPUT' });
      }
      s[f] = n;
    }
  }
  if (Array.isArray(req.body?.defaultTerms)) {
    s.defaultTerms = req.body.defaultTerms
      .filter((t) => typeof t === 'string')
      .map((t) => t.trim())
      .filter(Boolean);
  }
  await s.save();
  return res.json(serializeSettings(s));
});

// ─── DEFAULT UPI QR IMAGE UPLOAD / DELETE ───────────────────────────────────
router.post('/settings/upi-qr', auth, upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }
  const s = await getOrCreateSettings();
  const oldKey = s.upiQrKey;
  const uploaded = await uploadImages([req.file]);
  s.upiQrKey = uploaded[0].key;
  s.upiQrUrl = uploaded[0].url;
  await s.save();
  if (oldKey && oldKey !== s.upiQrKey) {
    await deleteUploadedKeys([oldKey]).catch(() => {});
  }
  return res.json(serializeSettings(s));
});

router.delete('/settings/upi-qr', auth, async (req, res) => {
  const s = await getOrCreateSettings();
  const oldKey = s.upiQrKey;
  s.upiQrKey = '';
  s.upiQrUrl = '';
  await s.save();
  if (oldKey) {
    await deleteUploadedKeys([oldKey]).catch(() => {});
  }
  return res.json(serializeSettings(s));
});

// ─── ATOMIC NEXT NUMBER ─────────────────────────────────────────────────────
router.post('/next-number', auth, async (req, res) => {
  const kind = req.body?.kind === 'estimate' ? 'estimate' : 'invoice';
  await getOrCreateSettings();

  const field = kind === 'estimate' ? 'nextEstimateNumber' : 'nextInvoiceNumber';
  const updated = await InvoiceSettings.findOneAndUpdate(
    { key: 'default' },
    { $inc: { [field]: 1 } },
    { new: false }
  );
  const seq = updated ? updated[field] : kind === 'estimate' ? 1 : 106;
  const prefix = updated
    ? kind === 'estimate'
      ? updated.estimatePrefix || 'EST'
      : updated.invoicePrefix || 'NYX'
    : kind === 'estimate'
      ? 'EST'
      : 'NYX';
  const padded = kind === 'estimate' ? String(seq).padStart(3, '0') : String(seq);
  return res.json({ number: `${prefix}-${padded}`, seq, prefix });
});

// ─── LIST / GET GENERATED DOCUMENTS ─────────────────────────────────────────
router.get('/', auth, async (req, res) => {
  const filter = {};
  if (typeof req.query.clientId === 'string' && req.query.clientId.trim()) {
    if (!mongoose.isValidObjectId(req.query.clientId.trim())) {
      return res.json({ documents: [] });
    }
    filter.clientId = req.query.clientId.trim();
  }
  if (req.query.kind === 'invoice' || req.query.kind === 'estimate') {
    filter.kind = req.query.kind;
  }
  const docs = await GeneratedDocument.find(filter).sort({ createdAt: -1 });
  return res.json({ documents: docs.map(serializeDoc) });
});

router.get('/:id', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const doc = await GeneratedDocument.findById(req.params.id);
  if (!doc) return res.status(404).json({ error: 'NOT_FOUND' });
  return res.json(serializeDoc(doc));
});

// ─── SAVE GENERATED INVOICE / ESTIMATE + PDF UPLOAD ─────────────────────────
router.post(
  '/',
  auth,
  uploadInvoiceWithQr.fields([
    { name: 'file', maxCount: 1 },
    { name: 'qrFile', maxCount: 1 },
  ]),
  async (req, res) => {
  let meta;
  try {
    meta = JSON.parse(req.body?.meta ?? '{}');
  } catch {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  const kind = meta.kind === 'estimate' ? 'estimate' : 'invoice';
  const number = typeof meta.number === 'string' ? meta.number.trim() : '';
  const clientName =
    typeof meta.clientName === 'string' ? meta.clientName.trim() : '';
  const projectTitle =
    typeof meta.projectTitle === 'string' ? meta.projectTitle.trim() : '';

  if (!number || !clientName || !projectTitle) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  const pdfFile = req.files?.file?.[0] ?? null;
  const qrFile = req.files?.qrFile?.[0] ?? null;

  let pdfKey = '';
  let pdfUrl = '';
  const fileName =
    pdfFile?.originalname ||
    `${number}_${clientName.replace(/[^A-Za-z0-9]/g, '_')}.pdf`;

  if (pdfFile) {
    const uploaded = await uploadImages([pdfFile]);
    pdfKey = uploaded[0].key;
    pdfUrl = uploaded[0].url;
  }

  let customUpiQrKey = '';
  let customUpiQrUrl =
    typeof meta.customUpiQrUrl === 'string' ? meta.customUpiQrUrl.trim() : '';
  if (qrFile) {
    const uploadedQr = await uploadImages([qrFile]);
    customUpiQrKey = uploadedQr[0].key;
    customUpiQrUrl = uploadedQr[0].url;
  }

  const validClientId =
    meta.clientId && mongoose.isValidObjectId(meta.clientId)
      ? meta.clientId
      : null;

  try {
    const doc = await GeneratedDocument.create({
      kind,
      number,
      clientId: validClientId,
      clientName,
      clientAttn: String(meta.clientAttn ?? ''),
      clientAddress1: String(meta.clientAddress1 ?? ''),
      clientAddress2: String(meta.clientAddress2 ?? ''),
      clientPhone: String(meta.clientPhone ?? ''),
      clientEmail: String(meta.clientEmail ?? ''),
      clientGstin: String(meta.clientGstin ?? ''),
      projectTitle,
      projectRefCode: String(meta.projectRefCode ?? ''),
      stage: kind === 'invoice' ? meta.stage ?? null : null,
      stagePercent: meta.stagePercent ?? null,
      issueDateEpochMs: Number(meta.issueDateEpochMs ?? Date.now()),
      dueDateEpochMs: Number(meta.dueDateEpochMs ?? Date.now()),
      receivedOnEpochMs: meta.receivedOnEpochMs ?? null,
      status: meta.status ?? (kind === 'estimate' ? 'draft' : 'pending'),
      method: meta.method ?? 'upi',
      upiApp: meta.upiApp ?? null,
      items: Array.isArray(meta.items) ? meta.items : [],
      subtotalPaise: Number(meta.subtotalPaise ?? 0),
      discountPaise: Number(meta.discountPaise ?? 0),
      gstPercent: Number(meta.gstPercent ?? 0),
      gstPaise: Number(meta.gstPaise ?? 0),
      grandTotalPaise: Number(meta.grandTotalPaise ?? 0),
      previouslyPaidPaise: Number(meta.previouslyPaidPaise ?? 0),
      previousPayments: Array.isArray(meta.previousPayments)
        ? meta.previousPayments
        : [],
      payAmountPaise: Number(meta.payAmountPaise ?? 0),
      balanceAfterPaise: Number(meta.balanceAfterPaise ?? 0),
      templateId: meta.templateId ?? 'classic',
      showDueDate: meta.showDueDate !== false,
      showTagline: meta.showTagline !== false,
      showProjectRef: meta.showProjectRef !== false,
      showGstin: meta.showGstin !== false,
      showPaymentDetails: meta.showPaymentDetails !== false,
      showUpiQr: Boolean(meta.showUpiQr),
      customUpiQrKey,
      customUpiQrUrl,
      showNotes: meta.showNotes !== false,
      showTerms: meta.showTerms !== false,
      notes: String(meta.notes ?? ''),
      terms: Array.isArray(meta.terms) ? meta.terms : [],
      pdfKey,
      pdfUrl,
      fileName,
      paymentSynced: false,
      createdBy: req.user.name,
    });

    // Mirror onto existing Client record (invoices[] + optional payment if paid!)
    if (validClientId) {
      const client = await Client.findById(validClientId);
      if (client) {
        if (pdfKey && pdfUrl) {
          const category =
            kind === 'invoice'
              ? doc.stage === 'final'
                ? 'FINAL'
                : doc.stage === 'advance'
                  ? 'ADVANCE'
                  : 'OTHER'
              : 'OTHER';
          client.invoices.push({
            key: pdfKey,
            url: pdfUrl,
            fileName,
            mimeType: 'application/pdf',
            category,
            uploadedBy: req.user.name,
            uploadedAt: new Date(),
          });
        }
        if (kind === 'invoice' && doc.status === 'paid' && doc.payAmountPaise > 0) {
          client.payments.push({
            amount: doc.payAmountPaise / 100,
            date: istNow(new Date(doc.receivedOnEpochMs ?? doc.issueDateEpochMs)).date,
            method: methodLabel(doc.method, doc.upiApp),
            note: `Invoice ${doc.number}${doc.stage ? ` (${doc.stage})` : ''}`,
            recordedBy: req.user.name,
            recordedAt: new Date(),
          });
          doc.paymentSynced = true;
          await doc.save();
        }
        await client.save();
      }
    }

    return res.status(201).json(serializeDoc(doc));
  } catch (err) {
    const keysToDelete = [pdfKey, customUpiQrKey].filter(Boolean);
    if (keysToDelete.length > 0) await deleteUploadedKeys(keysToDelete);
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'ALREADY_SUBMITTED' });
    }
    throw err;
  }
});

// ─── EDIT / REGENERATE EXISTING INVOICE OR ESTIMATE ─────────────────────────
router.patch(
  '/:id',
  auth,
  uploadInvoiceWithQr.fields([
    { name: 'file', maxCount: 1 },
    { name: 'qrFile', maxCount: 1 },
  ]),
  async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const doc = await GeneratedDocument.findById(req.params.id);
  if (!doc) return res.status(404).json({ error: 'NOT_FOUND' });

  let meta;
  try {
    meta = JSON.parse(req.body?.meta ?? '{}');
  } catch {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  const pdfFile = req.files?.file?.[0] ?? null;
  const qrFile = req.files?.qrFile?.[0] ?? null;

  const oldPdfKey = doc.pdfKey;
  let newPdfKey = oldPdfKey;
  let newPdfUrl = doc.pdfUrl;
  let newFileName = doc.fileName;

  if (pdfFile) {
    const uploaded = await uploadImages([pdfFile]);
    newPdfKey = uploaded[0].key;
    newPdfUrl = uploaded[0].url;
    newFileName = pdfFile.originalname || doc.fileName;
  }

  const oldQrKey = doc.customUpiQrKey;
  let newQrKey = oldQrKey;
  let newQrUrl = doc.customUpiQrUrl;
  if (qrFile) {
    const uploadedQr = await uploadImages([qrFile]);
    newQrKey = uploadedQr[0].key;
    newQrUrl = uploadedQr[0].url;
  } else if (meta.customUpiQrUrl === '') {
    newQrKey = '';
    newQrUrl = '';
  } else if (
    typeof meta.customUpiQrUrl === 'string' &&
    meta.customUpiQrUrl.trim() !== doc.customUpiQrUrl
  ) {
    newQrKey = '';
    newQrUrl = meta.customUpiQrUrl.trim();
  }

  doc.set({
    kind: meta.kind === 'estimate' ? 'estimate' : doc.kind,
    clientName: String(meta.clientName ?? doc.clientName).trim(),
    clientAttn: String(meta.clientAttn ?? doc.clientAttn),
    clientAddress1: String(meta.clientAddress1 ?? doc.clientAddress1),
    clientAddress2: String(meta.clientAddress2 ?? doc.clientAddress2),
    clientPhone: String(meta.clientPhone ?? doc.clientPhone),
    clientEmail: String(meta.clientEmail ?? doc.clientEmail),
    clientGstin: String(meta.clientGstin ?? doc.clientGstin),
    projectTitle: String(meta.projectTitle ?? doc.projectTitle).trim(),
    projectRefCode: String(meta.projectRefCode ?? doc.projectRefCode),
    stage:
      (meta.kind ?? doc.kind) === 'invoice' ? meta.stage ?? doc.stage : null,
    stagePercent: meta.stagePercent ?? doc.stagePercent,
    dueDateEpochMs: Number(meta.dueDateEpochMs ?? doc.dueDateEpochMs),
    receivedOnEpochMs: meta.receivedOnEpochMs ?? doc.receivedOnEpochMs,
    status: meta.status ?? doc.status,
    method: 'upi',
    upiApp: meta.upiApp ?? doc.upiApp,
    items: Array.isArray(meta.items) ? meta.items : doc.items,
    subtotalPaise: Number(meta.subtotalPaise ?? doc.subtotalPaise),
    discountPaise: Number(meta.discountPaise ?? doc.discountPaise),
    gstPercent: Number(meta.gstPercent ?? doc.gstPercent),
    gstPaise: Number(meta.gstPaise ?? doc.gstPaise),
    grandTotalPaise: Number(meta.grandTotalPaise ?? doc.grandTotalPaise),
    previouslyPaidPaise: Number(
      meta.previouslyPaidPaise ?? doc.previouslyPaidPaise
    ),
    previousPayments: Array.isArray(meta.previousPayments)
      ? meta.previousPayments
      : doc.previousPayments,
    payAmountPaise: Number(meta.payAmountPaise ?? doc.payAmountPaise),
    balanceAfterPaise: Number(meta.balanceAfterPaise ?? doc.balanceAfterPaise),
    templateId: meta.templateId ?? doc.templateId,
    showDueDate:
      meta.showDueDate !== undefined
        ? meta.showDueDate !== false
        : doc.showDueDate,
    showTagline:
      meta.showTagline !== undefined
        ? meta.showTagline !== false
        : doc.showTagline,
    showProjectRef:
      meta.showProjectRef !== undefined
        ? meta.showProjectRef !== false
        : doc.showProjectRef,
    showGstin:
      meta.showGstin !== undefined ? meta.showGstin !== false : doc.showGstin,
    showPaymentDetails:
      meta.showPaymentDetails !== undefined
        ? meta.showPaymentDetails !== false
        : doc.showPaymentDetails,
    showUpiQr:
      meta.showUpiQr !== undefined ? Boolean(meta.showUpiQr) : doc.showUpiQr,
    customUpiQrKey: newQrKey,
    customUpiQrUrl: newQrUrl,
    showNotes:
      meta.showNotes !== undefined ? meta.showNotes !== false : doc.showNotes,
    showTerms:
      meta.showTerms !== undefined ? meta.showTerms !== false : doc.showTerms,
    notes: String(meta.notes ?? doc.notes),
    terms: Array.isArray(meta.terms) ? meta.terms : doc.terms,
    pdfKey: newPdfKey,
    pdfUrl: newPdfUrl,
    fileName: newFileName,
  });

  await doc.save();

  if (doc.clientId) {
    const client = await Client.findById(doc.clientId);
    if (client) {
      let dirty = false;
      if (newPdfKey && newPdfUrl && newPdfKey !== oldPdfKey) {
        if (oldPdfKey) {
          client.invoices = client.invoices.filter((i) => i.key !== oldPdfKey);
        }
        client.invoices.push({
          key: newPdfKey,
          url: newPdfUrl,
          fileName: newFileName,
          mimeType: 'application/pdf',
          category:
            doc.kind === 'invoice'
              ? doc.stage === 'final'
                ? 'FINAL'
                : doc.stage === 'advance'
                  ? 'ADVANCE'
                  : 'OTHER'
              : 'OTHER',
          uploadedBy: req.user.name,
          uploadedAt: new Date(),
        });
        dirty = true;
      }
      if (
        doc.kind === 'invoice' &&
        doc.status === 'paid' &&
        !doc.paymentSynced &&
        doc.payAmountPaise > 0
      ) {
        client.payments.push({
          amount: doc.payAmountPaise / 100,
          date: istNow(new Date(doc.receivedOnEpochMs ?? Date.now())).date,
          method: methodLabel(doc.method, doc.upiApp),
          note: `Invoice ${doc.number}${doc.stage ? ` (${doc.stage})` : ''}`,
          recordedBy: req.user.name,
          recordedAt: new Date(),
        });
        doc.paymentSynced = true;
        await doc.save();
        dirty = true;
      }
      if (dirty) await client.save();
    }
    if (oldPdfKey && newPdfKey !== oldPdfKey) {
      await deleteUploadedKeys([oldPdfKey]);
    }
  }
  if (oldQrKey && oldQrKey !== newQrKey) {
    await deleteUploadedKeys([oldQrKey]).catch(() => {});
  }

  return res.json(serializeDoc(doc));
});

// ─── UPDATE STATUS (e.g. Mark Paid -> auto-sync payment to Client) ──────────
router.patch('/:id/status', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const doc = await GeneratedDocument.findById(req.params.id);
  if (!doc) return res.status(404).json({ error: 'NOT_FOUND' });

  const status = String(req.body?.status ?? '').trim().toLowerCase();
  if (!['draft', 'pending', 'paid', 'accepted', 'expired'].includes(status)) {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }

  doc.status = status;
  if (typeof req.body?.method === 'string') {
    doc.method = req.body.method;
  }
  if (req.body?.receivedOnEpochMs) {
    doc.receivedOnEpochMs = Number(req.body.receivedOnEpochMs);
  } else if (status === 'paid' && !doc.receivedOnEpochMs) {
    doc.receivedOnEpochMs = Date.now();
  }

  if (
    doc.kind === 'invoice' &&
    status === 'paid' &&
    !doc.paymentSynced &&
    doc.clientId &&
    doc.payAmountPaise > 0
  ) {
    const client = await Client.findById(doc.clientId);
    if (client) {
      client.payments.push({
        amount: doc.payAmountPaise / 100,
        date: istNow(new Date(doc.receivedOnEpochMs ?? Date.now())).date,
        method: methodLabel(doc.method, doc.upiApp),
        note: `Invoice ${doc.number}${doc.stage ? ` (${doc.stage})` : ''}`,
        recordedBy: req.user.name,
        recordedAt: new Date(),
      });
      await client.save();
      doc.paymentSynced = true;
    }
  }

  await doc.save();
  return res.json(serializeDoc(doc));
});

// ─── DELETE GENERATED DOCUMENT ──────────────────────────────────────────────
router.delete('/:id', auth, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(404).json({ error: 'NOT_FOUND' });
  }
  const doc = await GeneratedDocument.findByIdAndDelete(req.params.id);
  if (!doc) return res.status(404).json({ error: 'NOT_FOUND' });

  const keysToDelete = [doc.pdfKey, doc.customUpiQrKey].filter(Boolean);
  if (keysToDelete.length > 0) {
    await deleteUploadedKeys(keysToDelete);
  }
  if (doc.pdfKey && doc.clientId) {
    await Client.updateOne(
      { _id: doc.clientId },
      { $pull: { invoices: { key: doc.pdfKey } } }
    );
  }
  return res.json({ ok: true });
});

export default router;
