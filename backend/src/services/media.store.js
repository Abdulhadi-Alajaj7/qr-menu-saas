import mongoose from 'mongoose';
import { MediaAsset, Restaurant, Product, Category, User } from '../models/index.js';
import { createMongoSubscriptionStore } from './subscription.store.js';
import { OBJECT_ID, publicImagePath } from '../utils/managed-image.js';
import { MEDIA_KINDS } from '../config/media.js';

function id(value) {
  if (typeof value !== 'string' || !OBJECT_ID.test(value)) throw new Error('Verified identifier required');
  return value.toLowerCase();
}

function scopedSlot({ ownerId, restaurantId, kind, targetId }) {
  if (!MEDIA_KINDS.includes(kind)) throw new Error('Invalid media kind');
  return { ownerId: id(ownerId), restaurantId: id(restaurantId), kind, targetId: id(targetId) };
}

const settingsField = kind => kind === 'logo' ? 'logoUrl' : 'coverImageUrl';

export function createMongoMediaStore({
  mediaModel = MediaAsset, restaurantModel = Restaurant, productModel = Product, categoryModel = Category, userModel = User,
  subscriptionStore = createMongoSubscriptionStore()
} = {}) {
  function targetQuery(slot, { archived = false, expected } = {}) {
    const scope = scopedSlot(slot);
    const isProduct = scope.kind === 'product';
    const model = isProduct ? productModel : restaurantModel;
    const filter = isProduct
      ? { _id: scope.targetId, restaurantId: scope.restaurantId }
      : { _id: scope.restaurantId, ownerId: scope.ownerId };
    if (!archived) filter.archivedAt = null;
    const field = isProduct ? 'imageUrl' : 'menuSettings.' + settingsField(scope.kind);
    if (expected !== undefined) filter[field] = expected;
    return { model, filter, field };
  }

  async function usage(ownerId, session) {
    let query = mediaModel.aggregate([
      { $match: { ownerId: new mongoose.Types.ObjectId(id(ownerId)) } },
      { $group: { _id: null, bytes: { $sum: '$byteLength' }, count: { $sum: 1 } } }
    ]);
    if (session) query = query.session(session);
    const [result] = await query;
    return { bytes: result?.bytes ?? 0, count: result?.count ?? 0 };
  }

  return {
    transaction: (ownerId, operation) => subscriptionStore.runOwnerTransaction(id(ownerId), ({ session }) => operation(session)),
    usage,
    list: ({ ownerId, page, limit }) => mediaModel.find({ ownerId: id(ownerId) })
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    findOwnedRestaurant: ({ ownerId, restaurantId, session }) => restaurantModel.findOne({
      _id: id(restaurantId), ownerId: id(ownerId), archivedAt: null
    }).select('_id').session(session).lean(),
    findTarget(slot, session) {
      const { model, filter } = targetQuery(slot);
      return model.findOne(filter).select('_id').session(session).lean();
    },
    findSlot: (slot, session) => mediaModel.findOne(scopedSlot(slot)).session(session).lean(),
    findOwnedAsset: (ownerId, assetId, session) => mediaModel.findOne({ _id: id(assetId), ownerId: id(ownerId) })
      .session(session).lean(),
    findAsset: assetId => mediaModel.findOne({ _id: id(assetId) }).lean(),
    async create(asset, session) {
      const [created] = await mediaModel.create([asset], { session });
      return created;
    },
    async remove(ownerId, assetId, session) {
      const result = await mediaModel.deleteOne({ _id: id(assetId), ownerId: id(ownerId) }, { session });
      if (result.deletedCount !== 1) throw new Error('Media asset changed');
    },
    async attach(slot, path, session) {
      const { model, filter, field } = targetQuery(slot);
      const result = await model.updateOne(filter, { $set: { [field]: path }, $inc: { __v: 1 } }, { session, runValidators: true });
      return result.matchedCount === 1;
    },
    // Never clear a newer or external URL. Archived targets can be cleaned.
    async detach(asset, session) {
      const slot = { ownerId: String(asset.ownerId), restaurantId: String(asset.restaurantId),
        targetId: String(asset.targetId), kind: asset.kind };
      const { model, filter, field } = targetQuery(slot, { archived: true, expected: publicImagePath(String(asset._id)) });
      await model.updateOne(filter, { $set: { [field]: null }, $inc: { __v: 1 } }, { session, runValidators: true });
    },
    async isPublic(asset) {
      const restaurantId = id(String(asset.restaurantId));
      const restaurant = await restaurantModel.findOne({
        _id: restaurantId, ownerId: id(String(asset.ownerId)), archivedAt: null, status: 'active', platformSuspendedAt: null,
        publishedAt: { $type: 'date' }
      }).select('menuSettings').lean();
      if (!restaurant || !await userModel.exists({ _id: id(String(asset.ownerId)), role: 'owner', status: 'active' })) return false;
      const path = publicImagePath(String(asset._id));
      if (asset.kind !== 'product') return restaurant.menuSettings?.[settingsField(asset.kind)] === path;
      if (restaurant.menuSettings?.showProductImages === false) return false;
      const filter = { _id: id(String(asset.targetId)), restaurantId, archivedAt: null, imageUrl: path };
      if (!restaurant.menuSettings?.showUnavailableProducts) filter.isAvailable = true;
      const product = await productModel.findOne(filter).select('categoryId').lean();
      return Boolean(product && await categoryModel.exists({
        _id: product.categoryId, restaurantId, archivedAt: null, isActive: true
      }));
    },
    async readBytes(asset) {
      const result = await mediaModel.findOne({
        _id: id(String(asset._id)), ownerId: id(String(asset.ownerId)), restaurantId: id(String(asset.restaurantId))
      }).select('+data');
      return result?.data ? Buffer.from(result.data) : null;
    }
  };
}
