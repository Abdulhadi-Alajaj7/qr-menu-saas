import { MAX_PUBLIC_CATEGORIES, MAX_PUBLIC_PRODUCTS } from '../src/services/publishing.store.js';

export function memoryPublishingStore(restaurantRecords, categoryRecords, productRecords, userRecords) {
  function owned({ ownerId, restaurantId }) {
    const item = restaurantRecords.get(restaurantId);
    return item && item.ownerId === ownerId && !item.archivedAt ? item : null;
  }

  return {
    async findOwned(scope) {
      const item = owned(scope);
      return item ? structuredClone(item) : null;
    },
    async updateSettings({ ownerId, restaurantId, settings }) {
      const item = owned({ ownerId, restaurantId });
      if (!item) return null;
      item.menuSettings = { ...item.menuSettings, ...settings };
      item.__v++;
      return structuredClone(item);
    },
    async publish({ ownerId, restaurantId, now }) {
      const item = owned({ ownerId, restaurantId });
      if (!item || item.status !== 'active' || item.platformSuspendedAt || item.publishedAt) return null;
      item.publishedAt = now;
      item.__v++;
      return structuredClone(item);
    },
    async unpublish(scope) {
      const item = owned(scope);
      if (!item) return null;
      item.publishedAt = null;
      item.__v++;
      return structuredClone(item);
    },
    async findPublished(slug) {
      const item = [...restaurantRecords.values()].find(restaurant => restaurant.slug === slug &&
        restaurant.status === 'active' && !restaurant.archivedAt && !restaurant.platformSuspendedAt && restaurant.publishedAt instanceof Date &&
        (!userRecords || (userRecords.get(restaurant.ownerId)?.status === 'active' && userRecords.get(restaurant.ownerId)?.role === 'owner')));
      return item ? structuredClone(item) : null;
    },
    async loadVisibleMenu({ restaurantId, showUnavailableProducts }) {
      const order = (a, b) => a.sortOrder - b.sortOrder || a._id.localeCompare(b._id);
      const categories = [...categoryRecords.values()].filter(category =>
        category.restaurantId === restaurantId && !category.archivedAt && category.isActive)
        .sort(order).slice(0, MAX_PUBLIC_CATEGORIES + 1);
      if (categories.length > MAX_PUBLIC_CATEGORIES || categories.length === 0) {
        return { categories: structuredClone(categories), products: [] };
      }
      const ids = new Set(categories.map(category => category._id));
      const products = [...productRecords.values()].filter(product =>
        product.restaurantId === restaurantId && !product.archivedAt && ids.has(product.categoryId) &&
        (showUnavailableProducts || product.isAvailable))
        .sort(order).slice(0, MAX_PUBLIC_PRODUCTS + 1);
      return structuredClone({ categories, products });
    }
  };
}
