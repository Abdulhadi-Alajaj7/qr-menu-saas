import mongoose from 'mongoose';
import { reference, SUPPORTED_LOCALES } from './shared.js';

export const VIEW_RETENTION_DAYS = 180;

// Aggregate only: no IP addresses, visitor identifiers, cookies or event logs.
const schema = new mongoose.Schema({
  restaurantId: reference('Restaurant'),
  day: { type: Date, required: true, immutable: true,
    validate: value => value.getTime() % 86400000 === 0 },
  locale: { type: String, enum: SUPPORTED_LOCALES, required: true, immutable: true },
  views: { type: Number, required: true, min: 0, validate: Number.isSafeInteger }
}, { versionKey: false, strict: 'throw' });

schema.index({ restaurantId: 1, day: 1, locale: 1 }, { unique: true });
schema.index({ day: 1 }, { expireAfterSeconds: VIEW_RETENTION_DAYS * 86400 });

export const MenuViewDaily = mongoose.model('MenuViewDaily', schema);
