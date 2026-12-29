import mongoose from 'mongoose';

const slotRequestSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    date: {
      type: String,
      required: true,
    },
    slot: {
      type: Number,
      required: true,
      min: 0,
      max: 4,
    },
    type: {
      type: String,
      required: true,
      enum: ['LEAVE', 'SWITCH'],
    },
    targetHour: {
      type: Number,
      min: 0,
      max: 22,
      default: null,
    },
    reason: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    status: {
      type: String,
      required: true,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

slotRequestSchema.index({ user: 1, date: 1, slot: 1 }, { unique: true });

export const SlotRequest = mongoose.model('SlotRequest', slotRequestSchema);
