import { randomBytes } from 'node:crypto';

function collection(records, defaults, activeField, filterFields) {
  const found = ({ restaurantId, id }) => {
    const item = records.get(id);
    return item && item.restaurantId === restaurantId && !item.archivedAt ? item : null;
  };
  return {
    async create(restaurantId, data) {
      const _id = randomBytes(12).toString('hex');
      const item = {
        ...defaults, ...data, _id, restaurantId, archivedAt: null, __v: 0,
        createdAt: new Date(), updatedAt: new Date()
      };
      records.set(_id, structuredClone(item));
      return structuredClone(item);
    },
    async list({ restaurantId, page, limit, ...filters }) {
      const items = [...records.values()].filter(item => item.restaurantId === restaurantId &&
        !item.archivedAt && filterFields.every(key => filters[key] === undefined || filters[key] === item[key]))
        .sort((a, b) => a.sortOrder - b.sortOrder || a._id.localeCompare(b._id));
      return { items: structuredClone(items.slice((page - 1) * limit, page * limit)), total: items.length };
    },
    async find(scope) {
      const item = found(scope);
      return item ? structuredClone(item) : null;
    },
    async update({ restaurantId, id, version, patch }) {
      const item = found({ restaurantId, id });
      if (!item || item.__v !== version) return null;
      Object.assign(item, structuredClone(patch), { __v: version + 1, updatedAt: new Date() });
      return structuredClone(item);
    },
    async archive({ restaurantId, id, now }) {
      const item = found({ restaurantId, id });
      if (!item) return null;
      Object.assign(item, { archivedAt: now, [activeField]: false, __v: item.__v + 1, updatedAt: now });
      return structuredClone(item);
    }
  };
}

export function memoryMenuStore() {
  const categoryRecords = new Map();
  const productRecords = new Map();
  return {
    categoryRecords, productRecords,
    categories: collection(categoryRecords, { sortOrder: 0, isActive: true }, 'isActive', ['isActive']),
    products: collection(productRecords, {
      sortOrder: 0, isAvailable: true, imageUrl: null, description: null
    }, 'isAvailable', ['isAvailable', 'categoryId']),
    async findCategoryReferences({ restaurantId, ids }) {
      return structuredClone(ids.map(id => categoryRecords.get(id))
        .filter(item => item?.restaurantId === restaurantId));
    }
  };
}
