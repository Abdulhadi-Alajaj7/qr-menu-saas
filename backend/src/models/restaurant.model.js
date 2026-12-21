import mongoose from 'mongoose';
import { reference, STATUS, SUPPORTED_LOCALES } from './shared.js';
import { menuSettingsSchema } from './menu-settings.js';

export const SUPPORTED_CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

const restaurantSchema = new mongoose.Schema({
  ownerId: reference('User'),
  name: { type: String, trim: true, required: true, maxlength: 120 },
  slug: {
    type: String, required: true, lowercase: true, trim: true,
    minlength: 3, maxlength: 80, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    immutable: true
  },
  currency: {
    type: String, trim: true, uppercase: true, required: true,
    validate: {
      validator: value => SUPPORTED_CURRENCIES.has(value),
      message: 'Unsupported currency code'
    },
    immutable: true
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
  description: { type: String, trim: true, maxlength: 1000, default: null },
  phone: { type: String, trim: true, maxlength: 40, default: null },
  address: { type: String, trim: true, maxlength: 300, default: null },
  status: { type: String, enum: STATUS, required: true, default: 'active' },
  archivedAt: { type: Date, default: null },
  // Independent of owner-controlled active/inactive status.
  platformSuspendedAt: { type: Date, default: null },
  publishedAt: { type: Date, default: null },
  menuSettings: { type: menuSettingsSchema, default: () => ({}) }
}, { timestamps: true });

restaurantSchema.path('defaultLocale').validate(function (locale) {
  const enabledLocales = this instanceof mongoose.Query
    ? this.get('enabledLocales')
    : this.enabledLocales;
  // Locale changes in the repository always provide the validated pair together.
  return Array.isArray(enabledLocales) && enabledLocales.includes(locale);
}, 'Default locale must be enabled');

restaurantSchema.index({ slug: 1 }, { unique: true });
restaurantSchema.index({ archivedAt: 1, createdAt: -1, _id: -1 });
restaurantSchema.index({ ownerId: 1, archivedAt: 1, createdAt: -1, _id: -1 });

export const Restaurant = mongoose.model('Restaurant', restaurantSchema);
