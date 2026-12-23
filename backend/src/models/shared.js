import { Schema } from 'mongoose';

export const SUPPORTED_LOCALES = ['ar', 'tr', 'en'];
export const STATUS = ['active', 'inactive'];

export function reference(ref) {
  return { type: Schema.Types.ObjectId, ref, required: true, immutable: true };
}

