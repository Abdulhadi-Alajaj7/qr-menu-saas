import mongoose from 'mongoose';
import { isStoredImageUrl } from '../utils/managed-image.js';

export const MENU_TEMPLATES = ['modern', 'classic', 'minimal'];
export const MENU_FONT_STYLES = ['sans', 'serif'];
export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export const DEFAULT_MENU_SETTINGS = Object.freeze({
  template: 'modern',
  fontStyle: 'sans',
  primaryColor: '#1f2937',
  accentColor: '#0f766e',
  backgroundColor: '#ffffff',
  textColor: '#111827',
  logoUrl: null,
  coverImageUrl: null,
  showProductImages: true,
  showDescriptions: true,
  showPrices: true,
  showUnavailableProducts: false
});

const color = field => ({
  type: String, default: DEFAULT_MENU_SETTINGS[field], match: HEX_COLOR, lowercase: true
});
const image = {
  type: String, default: null, trim: true,
  validate: { validator: value => value === null || isStoredImageUrl(value), message: 'Image URL must be HTTPS or a managed image' }
};

export const menuSettingsSchema = new mongoose.Schema({
  template: { type: String, enum: MENU_TEMPLATES, default: DEFAULT_MENU_SETTINGS.template },
  fontStyle: { type: String, enum: MENU_FONT_STYLES, default: DEFAULT_MENU_SETTINGS.fontStyle },
  primaryColor: color('primaryColor'),
  accentColor: color('accentColor'),
  backgroundColor: color('backgroundColor'),
  textColor: color('textColor'),
  logoUrl: image,
  coverImageUrl: image,
  showProductImages: { type: Boolean, default: DEFAULT_MENU_SETTINGS.showProductImages },
  showDescriptions: { type: Boolean, default: DEFAULT_MENU_SETTINGS.showDescriptions },
  showPrices: { type: Boolean, default: DEFAULT_MENU_SETTINGS.showPrices },
  showUnavailableProducts: { type: Boolean, default: DEFAULT_MENU_SETTINGS.showUnavailableProducts }
}, { _id: false, strict: 'throw' });

export function resolvedMenuSettings(stored) {
  // Older restaurants may have no menuSettings field yet.
  return Object.fromEntries(Object.entries(DEFAULT_MENU_SETTINGS).map(([key, value]) => [
    key, stored?.[key] === undefined ? value : stored[key]
  ]));
}
