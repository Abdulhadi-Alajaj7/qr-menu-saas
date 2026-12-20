import mongoose from 'mongoose';
import { reference, sortOrder, translatedName } from './shared.js';

const categorySchema = new mongoose.Schema({
  restaurantId: reference('Restaurant'),
  name: translatedName(),
  sortOrder,
  isActive: { type: Boolean, default: true },
  archivedAt: { type: Date, default: null }
}, { timestamps: true });

categorySchema.index({ restaurantId: 1, archivedAt: 1, sortOrder: 1, _id: 1 });

export const Category = mongoose.model('Category', categorySchema);
