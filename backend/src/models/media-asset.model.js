import mongoose from 'mongoose';
import { reference } from './shared.js';
import { MEDIA_KINDS, MAX_IMAGE_BYTES } from '../config/media.js';

const schema = new mongoose.Schema({
  ownerId: reference('User'),
  restaurantId: reference('Restaurant'),
  kind: { type: String, required: true, enum: MEDIA_KINDS, immutable: true },
  targetId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },
  contentType: { type: String, enum: ['image/webp'], required: true },
  width: { type: Number, min: 1, max: 1600, required: true, validate: Number.isSafeInteger },
  height: { type: Number, min: 1, max: 1600, required: true, validate: Number.isSafeInteger },
  byteLength: { type: Number, min: 1, max: MAX_IMAGE_BYTES, required: true, validate: Number.isSafeInteger },
  data: { type: Buffer, select: false, required: true, validate: {
    validator: function (value) { return Buffer.isBuffer(value) && value.length === this.byteLength; },
    message: 'Image bytes must match stored size'
  } }
}, { timestamps: true, strict: 'throw' });

schema.index({ restaurantId: 1, kind: 1, targetId: 1 }, { unique: true });
schema.index({ ownerId: 1, createdAt: -1, _id: -1 });

export const MediaAsset = mongoose.model('MediaAsset', schema);
