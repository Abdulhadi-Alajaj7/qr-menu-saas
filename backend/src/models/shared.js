import { Schema } from 'mongoose';

export const SUPPORTED_LOCALES = ['ar', 'tr', 'en'];
export const STATUS = ['active', 'inactive'];

export function reference(ref) {
  return { type: Schema.Types.ObjectId, ref, required: true, immutable: true };
}

export function translatedName() {
  const schema = new Schema(
    Object.fromEntries(
      SUPPORTED_LOCALES.map(locale => [
        locale, { type: String, trim: true, maxlength: 120 }
      ])
    ),
    { _id: false, strict: 'throw' }
  );
  return {
    type: schema,
    required: true,
    validate: {
      validator: value => SUPPORTED_LOCALES.some(locale => Boolean(value?.[locale]?.trim())),
      message: 'At least one translated name is required'
    }
  };
}

export function translatedDescription() {
  return new Schema(
    Object.fromEntries(
      SUPPORTED_LOCALES.map(locale => [
        locale, { type: String, trim: true, maxlength: 2000 }
      ])
    ),
    { _id: false, strict: 'throw' }
  );
}

export const sortOrder = {
  type: Number,
  min: 0,
  max: 100000,
  default: 0,
  validate: Number.isSafeInteger
};
