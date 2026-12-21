import { publicImagePath } from '../src/utils/managed-image.js';

// In-memory persistence substitute with serialized callbacks and rollback.
export function memoryMediaStore(restaurants, categories, products, userRecords) {
  const assets = new Map();
  let queue = Promise.resolve();
  const copy = asset => ({ ...asset, data: Buffer.from(asset.data) });
  const ownerAssets = ownerId => [...assets.values()].filter(row => row.ownerId === ownerId);
  const owned = (ownerId, restaurantId) => {
    const row = restaurants.get(restaurantId);
    return row?.ownerId === ownerId && !row.archivedAt ? row : null;
  };
  function target(slot, archived = false) {
    const row = slot.kind === 'product' ? products.get(slot.targetId) : restaurants.get(slot.restaurantId);
    const matches = slot.kind === 'product' ? row?.restaurantId === slot.restaurantId : row?.ownerId === slot.ownerId;
    return row && matches && (archived || !row.archivedAt) ? row : null;
  }
  const field = slot => slot.kind === 'product' ? 'imageUrl' : slot.kind === 'logo' ? 'logoUrl' : 'coverImageUrl';
  function container(row, slot) {
    if (slot.kind === 'product') return row;
    row.menuSettings ??= {};
    return row.menuSettings;
  }
  return {
    assets,
    transaction(_ownerId, callback) {
      const result = queue.then(async () => {
        const oldAssets = new Map([...assets].map(([key, value]) => [key, copy(value)]));
        const oldRestaurants = structuredClone(restaurants);
        const oldProducts = structuredClone(products);
        try { return await callback({ transaction: true }); }
        catch (err) {
          for (const [map, backup] of [[assets, oldAssets], [restaurants, oldRestaurants], [products, oldProducts]]) {
            map.clear(); for (const [key, value] of backup) map.set(key, value);
          }
          throw err;
        }
      });
      queue = result.catch(() => {});
      return result;
    },
    async usage(ownerId) {
      const items = ownerAssets(ownerId);
      return { bytes: items.reduce((sum, item) => sum + item.byteLength, 0), count: items.length };
    },
    async list({ ownerId, page, limit }) { return ownerAssets(ownerId).reverse().slice((page - 1) * limit, page * limit); },
    async findOwnedRestaurant({ ownerId, restaurantId }) { return owned(ownerId, restaurantId); },
    async findTarget(slot) { return target(slot); },
    async findSlot(slot) {
      return ownerAssets(slot.ownerId).find(row => row.restaurantId === slot.restaurantId && row.kind === slot.kind && row.targetId === slot.targetId);
    },
    async findOwnedAsset(ownerId, id) { const row = assets.get(id); return row?.ownerId === ownerId ? row : null; },
    async findAsset(id) { return assets.get(id); },
    async create(asset) {
      const row = copy({ ...asset, _id: String(asset._id), createdAt: new Date() });
      assets.set(row._id, row);
      return row;
    },
    async remove(ownerId, id) {
      if (assets.get(id)?.ownerId !== ownerId) throw new Error('Not owned');
      assets.delete(id);
    },
    async attach(slot, path) {
      const row = target(slot);
      if (!row) return false;
      container(row, slot)[field(slot)] = path;
      row.__v++;
      return true;
    },
    async detach(asset) {
      const row = target(asset, true);
      if (row && container(row, asset)[field(asset)] === publicImagePath(asset._id)) {
        container(row, asset)[field(asset)] = null;
        row.__v++;
      }
    },
    async isPublic(asset) {
      const restaurant = owned(asset.ownerId, asset.restaurantId);
      if (!restaurant || !restaurant.publishedAt || restaurant.status !== 'active' || restaurant.platformSuspendedAt) return false;
      if (userRecords && (userRecords.get(asset.ownerId)?.status !== 'active' || userRecords.get(asset.ownerId)?.role !== 'owner')) return false;
      const row = target(asset);
      if (!row || container(row, asset)[field(asset)] !== publicImagePath(asset._id)) return false;
      if (asset.kind !== 'product') return true;
      const category = categories.get(row.categoryId);
      return restaurant.menuSettings?.showProductImages !== false &&
        (row.isAvailable || restaurant.menuSettings?.showUnavailableProducts) &&
        category?.restaurantId === asset.restaurantId && !category.archivedAt && category.isActive;
    },
    async readBytes(asset) { const row = assets.get(asset._id); return row ? Buffer.from(row.data) : null; }
  };
}
