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
  // Merchant credentials are provisioned only by a Super Admin.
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
      notices: { type: mongoose.Schema.Types.Mixed, default: {} },
      revision: { type: Number, default: 0, min: 0 }
    }, { _id: false }),
    default: undefined
  },
  staff: {
    type: new mongoose.Schema({
      ownerId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
      mustChangePassword:{type:Boolean,default:true},
      revision:{type:Number,default:0,min:0}
    },{_id:false}),default:undefined
  },
  loyaltyWriteVersion:{type:Number,default:0,min:0},
  authEpoch: {type:Number,default:0,min:0},
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['owner', 'super_admin', 'cashier'], default: 'owner', required: true },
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
userSchema.index({ role:1,status:1,'loyalty.periodEnd':1 });
userSchema.index({ role: 1, createdAt: -1, _id: -1 });

userSchema.index({role:1,'staff.ownerId':1,createdAt:-1});

export const User = mongoose.model('User', userSchema);
