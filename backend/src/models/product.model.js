import mongoose from 'mongoose';
import { reference, sortOrder, translatedDescription, translatedName } from './shared.js';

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
  sortOrder,
  isAvailable: { type: Boolean, default: true }
}, { timestamps: true });

productSchema.index({ restaurantId: 1, categoryId: 1, sortOrder: 1, _id: 1 });

export const Product = mongoose.model('Product', productSchema);
