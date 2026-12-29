import mongoose from 'mongoose';

const itemSchema = new mongoose.Schema(
  {
    description: { type: String, required: true, trim: true },
    subDescription: { type: String, default: '', trim: true },
    qty: { type: Number, required: true, min: 1 },
    ratePaise: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const previousPaymentSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    date: { type: String, default: '' },
    amountPaise: { type: Number, required: true, min: 0 },
    method: { type: String, default: '' },
  },
  { _id: false }
);

const generatedDocumentSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['invoice', 'estimate'], required: true },
    number: { type: String, required: true, unique: true, trim: true },
    clientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Client',
      default: null,
    },
    clientName: { type: String, required: true, trim: true },
    clientAttn: { type: String, default: '', trim: true },
    clientAddress1: { type: String, default: '', trim: true },
    clientAddress2: { type: String, default: '', trim: true },
    clientPhone: { type: String, default: '', trim: true },
    clientEmail: { type: String, default: '', trim: true },
    clientGstin: { type: String, default: '', trim: true },
    projectTitle: { type: String, required: true, trim: true },
    projectRefCode: { type: String, default: '', trim: true },
    stage: {
      type: String,
      enum: ['advance', 'second', 'third', 'final', null],
      default: null,
    },
    stagePercent: { type: Number, default: null },
    issueDateEpochMs: { type: Number, required: true },
    dueDateEpochMs: { type: Number, required: true },
    receivedOnEpochMs: { type: Number, default: null },
    status: {
      type: String,
      enum: ['draft', 'pending', 'paid', 'accepted', 'expired'],
      default: 'pending',
    },
    method: {
      type: String,
      enum: ['upi', 'bank', 'card', 'cash'],
      default: 'upi',
    },
    upiApp: {
      type: String,
      enum: ['gpay', 'phonepe', 'paytm', 'bhim', 'other', null],
      default: null,
    },
    items: { type: [itemSchema], default: [] },
    subtotalPaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, default: 0, min: 0 },
    gstPercent: { type: Number, default: 18, min: 0, max: 100 },
    gstPaise: { type: Number, required: true, min: 0 },
    grandTotalPaise: { type: Number, required: true, min: 0 },
    previouslyPaidPaise: { type: Number, default: 0, min: 0 },
    previousPayments: { type: [previousPaymentSchema], default: [] },
    payAmountPaise: { type: Number, required: true, min: 0 },
    balanceAfterPaise: { type: Number, default: 0, min: 0 },
    templateId: {
      type: String,
      enum: ['classic', 'dark', 'minimal'],
      default: 'classic',
    },
    showDueDate: { type: Boolean, default: true },
    showTagline: { type: Boolean, default: true },
    showProjectRef: { type: Boolean, default: true },
    showGstin: { type: Boolean, default: true },
    showPaymentDetails: { type: Boolean, default: true },
    showUpiQr: { type: Boolean, default: true },
    customUpiQrKey: { type: String, default: '' },
    customUpiQrUrl: { type: String, default: '' },
    showNotes: { type: Boolean, default: true },
    showTerms: { type: Boolean, default: true },
    notes: { type: String, default: '', trim: true },
    terms: { type: [String], default: [] },
    pdfKey: { type: String, default: '' },
    pdfUrl: { type: String, default: '' },
    fileName: { type: String, default: '' },
    paymentSynced: { type: Boolean, default: false },
    createdBy: { type: String, default: '' },
  },
  { timestamps: true }
);

export const GeneratedDocument = mongoose.model(
  'GeneratedDocument',
  generatedDocumentSchema
);
