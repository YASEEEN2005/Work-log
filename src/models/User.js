import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  passwordHash: {
    type: String,
    required: true,
  },
  tokenVersion: {
    type: Number,
    default: 0,
  },
  startDate: {
    type: String,
    required: true,
  },
  envSlot: {
    type: Number,
    required: true,
    unique: true,
    enum: [1, 2],
  },
  nameCustomized: {
    type: Boolean,
    default: false,
  },
  usernameCustomized: {
    type: Boolean,
    default: false,
  },
  passwordCustomized: {
    type: Boolean,
    default: false,
  },
});

export function publicUser(user) {
  return {
    id: String(user._id),
    username: user.username,
    name: user.name,
    startDate: user.startDate,
  };
}

export const User = mongoose.model('User', userSchema);
