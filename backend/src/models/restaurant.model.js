import mongoose from 'mongoose';
import { reference, STATUS, SUPPORTED_LOCALES } from './shared.js';

const restaurantSchema = new mongoose.Schema({
  ownerId: reference('User'),
  name: { type: String, trim: true, required: true, maxlength: 120 },
  slug: {
    type: String, required: true, lowercase: true, trim: true,
    minlength: 3, maxlength: 80, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/
  },
  currency: {
    type: String, trim: true, uppercase: true, required: true,
    match: /^[A-Z]{3}$/
  },
  defaultLocale: {
    type: String, enum: SUPPORTED_LOCALES, required: true, default: 'ar'
  },
  enabledLocales: {
    type: [{ type: String, enum: SUPPORTED_LOCALES }],
    default: () => ['ar'],
    validate: {
      validator: locales => locales.length > 0 && new Set(locales).size === locales.length,
      message: 'Enabled locales must be nonempty and unique'
    }
  },
  status: { type: String, enum: STATUS, required: true, default: 'active' }
}, { timestamps: true });

restaurantSchema.path('defaultLocale').validate(function (locale) {
  return this.enabledLocales.includes(locale);
}, 'Default locale must be enabled');

restaurantSchema.index({ slug: 1 }, { unique: true });
restaurantSchema.index({ ownerId: 1, createdAt: -1 });

export const Restaurant = mongoose.model('Restaurant', restaurantSchema);
