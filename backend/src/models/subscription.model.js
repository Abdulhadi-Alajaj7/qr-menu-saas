import mongoose from 'mongoose';
import { reference } from './shared.js';
import { PLAN_CODES } from '../config/plans.js';

const subscriptionSchema = new mongoose.Schema({
  ownerId: reference('User'),
  planCode: { type: String, enum: PLAN_CODES, required: true, default: 'free' },
  periodStart: { type: Date, default: Date.now, required: true },
  periodEnd: { type: Date, default: null },
  cancelAtPeriodEnd: { type: Boolean, default: false },
  // An owner-scoped write lock for serializing quota checks and checkouts.
  revision: { type: Number, default: 0, min: 0, select: false }
}, { timestamps: true });

subscriptionSchema.index({ ownerId: 1 }, { unique: true });

export const Subscription = mongoose.model('Subscription', subscriptionSchema);
