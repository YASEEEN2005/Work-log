import mongoose from 'mongoose';

const invoiceSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    name: { type: String, default: 'Nylex' },
    tagline: { type: String, default: 'FAST. MODERN. SCALABLE.' },
    subtitle: { type: String, default: 'Web Design & Digital Agency' },
    addressLine1: { type: String, default: 'Wayanad, Kerala, India' },
    addressLine2: { type: String, default: '' },
    phone: { type: String, default: '+91 89214 42748' },
    email: { type: String, default: 'buildwithnylex@gmail.com' },
    website: { type: String, default: 'www.nylex.online' },
    accountName: { type: String, default: 'Nylex' },
    bank: { type: String, default: '' },
    accountNo: { type: String, default: '' },
    ifsc: { type: String, default: '' },
    upiId: { type: String, default: 'nylex@upi' },
    upiQrKey: { type: String, default: '' },
    upiQrUrl: { type: String, default: '' },
    defaultGst: { type: Number, default: 18, min: 0, max: 100 },
    defaultDueDays: { type: Number, default: 7, min: 0, max: 365 },
    invoicePrefix: { type: String, default: 'NYX' },
    nextInvoiceNumber: { type: Number, default: 106, min: 1 },
    estimatePrefix: { type: String, default: 'EST' },
    nextEstimateNumber: { type: Number, default: 1, min: 1 },
    stageAdvancePercent: { type: Number, default: 40, min: 1, max: 100 },
    stageSecondPercent: { type: Number, default: 30, min: 1, max: 100 },
    stageThirdPercent: { type: Number, default: 20, min: 1, max: 100 },
    defaultTerms: {
      type: [String],
      default: [
        'Payment received in full. Thank you for your business.',
        'Work begins after receipt of payment; source files are handed over on full settlement.',
        'Please quote the invoice number in your payment reference.',
      ],
    },
  },
  { timestamps: true }
);

export const InvoiceSettings = mongoose.model(
  'InvoiceSettings',
  invoiceSettingsSchema
);
