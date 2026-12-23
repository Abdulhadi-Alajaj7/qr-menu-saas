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
  // Only admin-provisioned loyalty merchants have these fields. Legacy owners remain unchanged.
  phone: { type: String, match: /^[1-9]\d{7,14}$/ },
  loyalty: {
    type: new mongoose.Schema({
      businessName: { type: String, maxlength: 120, required: true },
      locale: { type: String, enum: ['ar','tr','en'], required: true },
      phoneVerifiedAt: { type: Date, required: true },
      verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      reminderConsent: { type: Boolean, default: false },
      term: { type: String, enum: ['trial','monthly','semiannual','annual'], required: true },
      periodStart: { type: Date, required: true },
      periodEnd: { type: Date, required: true },
      updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      mustChangePassword: { type: Boolean, default: true },
      notices: { type: mongoose.Schema.Types.Mixed, default: {} }
    }, { _id: false }),
    default: undefined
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
userSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: 'string' } } });
userSchema.index({ 'loyalty.periodEnd': 1 });
userSchema.index({ role: 1, createdAt: -1, _id: -1 });

export const User = mongoose.model('User', userSchema);
