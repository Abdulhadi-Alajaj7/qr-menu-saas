import mongoose from 'mongoose';
import { reference } from './shared.js';
import { PAID_PLAN_CODES } from '../config/plans.js';

const mockPaymentSchema = new mongoose.Schema({
  ownerId: reference('User'),
  idempotencyKey: {
    type: String, required: true, immutable: true, match: /^[A-Za-z0-9_-]{8,128}$/
  },
  planCode: { type: String, required: true, enum: PAID_PLAN_CODES, immutable: true },
  demoAmountMinor: {
    type: Number, required: true, min: 0, immutable: true, validate: Number.isSafeInteger
  },
  demoCurrency: { type: String, required: true, enum: ['TRY'], immutable: true },
  mode: { type: String, enum: ['mock'], required: true, default: 'mock', immutable: true },
  status: { type: String, enum: ['simulated_success'], required: true, default: 'simulated_success', immutable: true },
  periodStart: { type: Date, required: true, immutable: true },
  periodEnd: { type: Date, required: true, immutable: true }
}, { timestamps: true });

mockPaymentSchema.index({ ownerId: 1, idempotencyKey: 1 }, { unique: true });
mockPaymentSchema.index({ ownerId: 1, createdAt: -1 });

export const MockPayment = mongoose.model('MockPayment', mockPaymentSchema);
