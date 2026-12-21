import mongoose from 'mongoose';
import { reference, STATUS } from './shared.js';
import { PLAN_CODES } from '../config/plans.js';

export const AUDIT_ACTIONS = ['owner_status_changed', 'restaurant_moderation_changed', 'subscription_assigned'];
export const ACTIVATION_SOURCES = ['free', 'mock', 'admin'];

const state = new mongoose.Schema({
  status: { type: String, enum: STATUS },
  platformSuspendedAt: { type: Date, default: undefined },
  planCode: { type: String, enum: PLAN_CODES },
  periodStart: { type: Date, default: undefined },
  periodEnd: { type: Date, default: undefined },
  cancelAtPeriodEnd: Boolean,
  activationSource: { type: String, enum: ACTIVATION_SOURCES }
}, { _id: false, strict: 'throw' });

const schema = new mongoose.Schema({
  actorId: reference('User'),
  targetId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  targetType: { type: String, enum: ['owner', 'restaurant', 'subscription'], required: true, immutable: true },
  action: { type: String, enum: AUDIT_ACTIONS, required: true, immutable: true },
  reason: { type: String, trim: true, minlength: 3, maxlength: 240, required: true, immutable: true },
  before: { type: state, required: true, immutable: true },
  after: { type: state, required: true, immutable: true },
  createdAt: { type: Date, required: true, immutable: true, default: Date.now }
}, { versionKey: false, strict: 'throw' });

schema.index({ createdAt: -1, _id: -1 });
schema.index({ targetId: 1, createdAt: -1, _id: -1 });

export const AdminAudit = mongoose.model('AdminAudit', schema);
