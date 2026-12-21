import mongoose from 'mongoose';
import { STATUS } from './shared.js';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 254,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['owner', 'super_admin'], default: 'owner', required: true },
  status: { type: String, enum: STATUS, default: 'active', required: true }
}, {
  timestamps: true,
  toJSON: {
    transform(_doc, result) {
      delete result.passwordHash;
      return result;
    }
  }
});

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1, createdAt: -1, _id: -1 });

export const User = mongoose.model('User', userSchema);
