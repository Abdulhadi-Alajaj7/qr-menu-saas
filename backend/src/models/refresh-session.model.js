import mongoose from 'mongoose';
import { reference } from './shared.js';

const refreshSessionSchema = new mongoose.Schema({
  userId: reference('User'),
  authEpoch: {type:Number,default:0,min:0},
  tokenHash: { type: String, match: /^[a-f0-9]{64}$/, required: true, select: false },
  usedTokenHashes: {
    type: [{ type: String, match: /^[a-f0-9]{64}$/ }],
    default: [],
    select: false
  },
  rotationCount: { type: Number, default: 0, min: 0, max: 1000 },
  expiresAt: { type: Date, required: true, immutable: true },
  revokedAt: { type: Date, default: null }
}, { timestamps: true });

refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshSessionSchema.index({ userId: 1, revokedAt: 1, expiresAt: 1 });

export const RefreshSession = mongoose.model('RefreshSession', refreshSessionSchema);
