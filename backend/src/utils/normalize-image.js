import sharp from 'sharp';
import { ApiError } from './api-error.js';
import { IMAGE_TYPES, MAX_UPLOAD_BYTES, MAX_INPUT_PIXELS, MAX_IMAGE_BYTES, MEDIA_KINDS } from '../config/media.js';

const signatures = {
  'image/jpeg': bytes => bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
  'image/png': bytes => bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
  'image/webp': bytes => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
};
const formats = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };
const maximum = { logo: 512, cover: 1600, product: 1200 };
let active = 0;

export async function normalizeImage(bytes, type, kind) {
  if (!MEDIA_KINDS.includes(kind)) throw new Error('Invalid media kind');
  if (!IMAGE_TYPES.includes(type)) throw new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'Use JPEG, PNG or WebP');
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw new ApiError(400, 'INVALID_IMAGE', 'Provide image bytes');
  if (bytes.length > MAX_UPLOAD_BYTES) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Image must be at most 5 MiB');
  if (!signatures[type](bytes)) throw new ApiError(400, 'INVALID_IMAGE', 'Image does not match its content type');
  if (active >= 2) throw new ApiError(429, 'MEDIA_BUSY', 'Image processor busy; retry later');
  active++;
  try {
    const input = () => sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'warning', pages: 1 });
    const metadata = await input().metadata();
    if (metadata.format !== formats[type] || (metadata.pages ?? 1) > 1 ||
        !metadata.width || !metadata.height || metadata.width * metadata.height > MAX_INPUT_PIXELS) {
      throw new ApiError(400, 'INVALID_IMAGE', 'Use a static image of at most 12 megapixels');
    }
    // Decode, auto-orient and re-encode; original bytes and metadata are never saved.
    for (const [ratio, quality] of [[1, 82], [1, 65], [0.75, 60], [0.5, 55]]) {
      const size = Math.max(1, Math.floor(maximum[kind] * ratio));
      const { data, info } = await input().rotate().resize({
        width: size, height: size, fit: 'inside', withoutEnlargement: true
      }).webp({ quality }).toBuffer({ resolveWithObject: true });
      if (data.length <= MAX_IMAGE_BYTES) {
        return { data, width: info.width, height: info.height, byteLength: data.length, contentType: 'image/webp' };
      }
    }
    throw new ApiError(413, 'IMAGE_TOO_COMPLEX', 'Image cannot fit the optimized size limit; upload a smaller image');
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(400, 'INVALID_IMAGE', 'Image is corrupt or exceeds decoding limits');
  } finally {
    active--;
  }
}
