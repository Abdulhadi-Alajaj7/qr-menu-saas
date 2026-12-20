import mongoose from 'mongoose';
import { reference, sortOrder, translatedDescription, translatedName } from './shared.js';
import { isStoredImageUrl } from '../utils/managed-image.js';

const productSchema = new mongoose.Schema({
  restaurantId: reference('Restaurant'),
  categoryId: {
    type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true
  },
  name: translatedName(),
  description: { type: translatedDescription(), default: undefined },
  priceMinor: {
    type: Number, required: true, min: 0, max: 100000000000,
    validate: { validator: Number.isSafeInteger, message: 'Price must be an integer in minor currency units' }
  },
  imageUrl: {
    type: String, default: null, trim: true,
    validate: { validator: value => value === null || isStoredImageUrl(value), message: 'Image URL must be HTTPS or a managed image' }
  },
  sortOrder,
  isAvailable: { type: Boolean, default: true },
  archivedAt: { type: Date, default: null }
}, { timestamps: true });

productSchema.index({ restaurantId: 1, archivedAt: 1, sortOrder: 1, _id: 1 });
productSchema.index({ restaurantId: 1, categoryId: 1, archivedAt: 1, sortOrder: 1, _id: 1 });

export const Product = mongoose.model('Product', productSchema);
