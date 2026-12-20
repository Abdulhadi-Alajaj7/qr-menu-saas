import mongoose from 'mongoose';
import { ApiError } from '../utils/api-error.js';
import { normalizeImage } from '../utils/normalize-image.js';
import { OBJECT_ID, publicImagePath } from '../utils/managed-image.js';
import { MAX_ACCOUNT_IMAGES, MAX_ACCOUNT_MEDIA_BYTES, MEDIA_KINDS } from '../config/media.js';
import { createMongoMediaStore } from './media.store.js';

const missing = () => new ApiError(404, 'MEDIA_NOT_FOUND', 'Image or target not found');
function validId(id) {
  if (typeof id !== 'string' || !OBJECT_ID.test(id)) throw missing();
  return id.toLowerCase();
}

function dto(asset) {
  const id = String(asset._id);
  return {
    id, restaurantId: String(asset.restaurantId), kind: asset.kind, targetId: String(asset.targetId),
    contentType: asset.contentType, width: asset.width, height: asset.height, byteLength: asset.byteLength,
    imageUrl: publicImagePath(id), previewUrl: '/api/v1/media/' + id,
    createdAt: asset.createdAt
  };
}

export function createMediaService({ store = createMongoMediaStore(), processImage = normalizeImage,
  maxBytes = MAX_ACCOUNT_MEDIA_BYTES, maxImages = MAX_ACCOUNT_IMAGES } = {}) {
  async function bytes(asset) {
    if (!asset) throw missing();
    const data = await store.readBytes(asset);
    if (!data) throw missing();
    return data;
  }

  return {
    async upload(ownerId, restaurantId, kind, targetId, raw, contentType) {
      if (!MEDIA_KINDS.includes(kind)) throw missing();
      const slot = { ownerId: validId(ownerId), restaurantId: validId(restaurantId),
        kind, targetId: validId(kind === 'product' ? targetId : restaurantId) };
      // Optimize before the DB transaction so retries do not repeat native decoding.
      const image = await processImage(raw, contentType, kind);
      return store.transaction(slot.ownerId, async session => {
        if (!await store.findOwnedRestaurant({ ...slot, session }) || !await store.findTarget(slot, session)) throw missing();
        const old = await store.findSlot(slot, session);
        const usage = await store.usage(slot.ownerId, session);
        if (usage.bytes - (old?.byteLength ?? 0) + image.byteLength > maxBytes ||
            usage.count + (old ? 0 : 1) > maxImages) {
          throw new ApiError(409, 'MEDIA_LIMIT_REACHED', 'Account image storage limit reached');
        }
        if (old) await store.remove(slot.ownerId, String(old._id), session);
        const asset = await store.create({ ...slot, ...image, _id: new mongoose.Types.ObjectId() }, session);
        if (!await store.attach(slot, publicImagePath(String(asset._id)), session)) throw missing();
        return dto(asset);
      });
    },
    async list(ownerId, { page, limit }) {
      ownerId = validId(ownerId);
      const assets = await store.list({ ownerId, page, limit });
      const usage = await store.usage(ownerId);
      return { images: assets.map(dto), page, limit, total: usage.count,
        usage: { bytes: usage.bytes, maxBytes, count: usage.count, maxImages } };
    },
    async preview(ownerId, assetId) {
      return bytes(await store.findOwnedAsset(validId(ownerId), validId(assetId), null));
    },
    async publicImage(assetId) {
      const asset = await store.findAsset(validId(assetId));
      if (!asset || !await store.isPublic(asset)) throw missing();
      return bytes(asset);
    },
    async delete(ownerId, assetId) {
      ownerId = validId(ownerId);
      assetId = validId(assetId);
      return store.transaction(ownerId, async session => {
        const asset = await store.findOwnedAsset(ownerId, assetId, session);
        if (!asset) throw missing();
        await store.detach(asset, session);
        await store.remove(ownerId, assetId, session);
      });
    }
  };
}
