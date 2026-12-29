import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0 },
    date: { type: String, required: true },
    method: { type: String, default: 'UPI', trim: true },
    note: { type: String, default: '', trim: true },
    recordedBy: { type: String, default: '' },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const updateSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true },
    createdBy: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const invoiceSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    url: { type: String, required: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    category: {
      type: String,
      enum: ['FINAL', 'ADVANCE', 'OTHER'],
      default: 'FINAL',
    },
    uploadedBy: { type: String, default: '' },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const clientSchema = new mongoose.Schema(
  {
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      default: null,
    },
    name: { type: String, required: true, trim: true },
    phone: { type: String, default: '', trim: true },
    email: { type: String, default: '', trim: true },
    business: { type: String, default: '', trim: true },
    projectTitle: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'ON_HOLD', 'COMPLETED'],
      default: 'ACTIVE',
    },
    totalCost: { type: Number, default: 0, min: 0 },
    payments: { type: [paymentSchema], default: [] },
    domainName: { type: String, default: '', trim: true },
    domainPurchaseEmail: { type: String, default: '', trim: true },
    domainEmailPasswordEnc: { type: String, default: '' },
    hostingProvider: { type: String, default: '', trim: true },
    handoverMessage: { type: String, default: '', trim: true },
    handoverNotes: { type: String, default: '', trim: true },
    completedAt: { type: Date, default: null },
    updates: { type: [updateSchema], default: [] },
    invoices: { type: [invoiceSchema], default: [] },
    notes: { type: String, default: '', trim: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

export const Client = mongoose.model('Client', clientSchema);
