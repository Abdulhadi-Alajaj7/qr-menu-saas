import { randomBytes } from 'node:crypto';

export function memoryRestaurantStore() {
  const restaurants = new Map();
  const owned = ({ ownerId, id }) => {
    const item = restaurants.get(id);
    return item && item.ownerId === ownerId && !item.archivedAt ? item : null;
  };

  return {
    restaurants,
    async create(data) {
      if ([...restaurants.values()].some(item => item.slug === data.slug)) {
        throw Object.assign(new Error('Duplicate slug'), { code: 11000 });
      }
      const _id = randomBytes(12).toString('hex');
      const item = { ...data, _id, __v: 0, createdAt: new Date(), updatedAt: new Date() };
      restaurants.set(_id, item);
      return structuredClone(item);
    },
    async listOwned({ ownerId, page, limit, status }) {
      const matches = [...restaurants.values()]
        .filter(item => item.ownerId === ownerId && !item.archivedAt && (status === undefined || item.status === status))
        .sort((a, b) => Number(b.createdAt) - Number(a.createdAt) || b._id.localeCompare(a._id));
      return { items: structuredClone(matches.slice((page - 1) * limit, page * limit)), total: matches.length };
    },
    async findOwned(scope) {
      const item = owned(scope);
      return item ? structuredClone(item) : null;
    },
    async updateOwned({ ownerId, id, version, patch }) {
      const item = owned({ ownerId, id });
      if (!item || item.__v !== version) return null;
      Object.assign(item, patch, { __v: version + 1, updatedAt: new Date() });
      return structuredClone(item);
    },
    async archiveOwned({ ownerId, id, now }) {
      const item = owned({ ownerId, id });
      if (!item) return null;
      Object.assign(item, { archivedAt: now, status: 'inactive', __v: item.__v + 1, updatedAt: now });
      return structuredClone(item);
    }
  };
}
