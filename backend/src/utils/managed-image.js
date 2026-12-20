import { isHttpsImageUrl } from './image-url.js';

export const OBJECT_ID = /^[a-f0-9]{24}$/i;
const MANAGED_PATH = /^\/api\/v1\/public\/media\/[a-f0-9]{24}$/;

export function publicImagePath(id) {
  if (typeof id !== 'string' || !OBJECT_ID.test(id)) throw new Error('Invalid media identifier');
  return '/api/v1/public/media/' + id.toLowerCase();
}

// Stored values can include server-generated relative URLs. JSON image input
// still accepts only external HTTPS URLs, never server-generated references.
export const isStoredImageUrl = value => isHttpsImageUrl(value) ||
  (typeof value === 'string' && MANAGED_PATH.test(value));
