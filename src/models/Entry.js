import mongoose from 'mongoose';

const imageSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    url: { type: String, required: true },
  },
  { _id: false }
);

const historySchema = new mongoose.Schema(
  {
    text: { type: String, required: true },
    images: { type: [imageSchema], default: [] },
    replacedAt: { type: Date, required: true },
  },
  { _id: false }
);

const entrySchema = new mongoose.Schema(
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
    text: {
      type: String,
      required: true,
    },
    images: {
      type: [imageSchema],
      default: [],
    },
    late: {
      type: Boolean,
      required: true,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    history: {
      type: [historySchema],
      default: [],
    },
  },
  { timestamps: true }
);

entrySchema.index({ user: 1, date: 1, slot: 1 }, { unique: true });

export const Entry = mongoose.model('Entry', entrySchema);
