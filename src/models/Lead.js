import mongoose from 'mongoose';

const leadSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, default: '', trim: true },
    email: { type: String, default: '', trim: true },
    business: { type: String, default: '', trim: true },
    service: { type: String, default: '', trim: true },
    source: { type: String, default: '', trim: true },
    estimatedBudget: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['NEW', 'CONTACTED', 'FOLLOW_UP', 'WON', 'LOST'],
      default: 'NEW',
    },
    followUpDate: { type: String, default: '' },
    followUpTime: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    convertedClientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Client',
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

export const Lead = mongoose.model('Lead', leadSchema);
