import { Category, Product } from '../models/index.js';

function tenant(restaurantId) {
  if (typeof restaurantId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(restaurantId)) {
    throw new Error('Verified restaurant tenant scope is required');
  }
  return { restaurantId };
}

const activeScope = ({ restaurantId, id }) => ({
  ...tenant(restaurantId), _id: id, archivedAt: null
});

function collection(model, activeField, listFields) {
  return {
    create(restaurantId, data) {
      return model.create({ ...data, ...tenant(restaurantId), archivedAt: null });
    },

    async list({ restaurantId, page, limit, ...filters }) {
      const filter = { ...tenant(restaurantId), archivedAt: null };
      for (const field of listFields) {
        if (filters[field] !== undefined) filter[field] = filters[field];
      }
      const [items, total] = await Promise.all([
        model.find(filter).sort({ sortOrder: 1, _id: 1 })
          .skip((page - 1) * limit).limit(limit).lean(),
        model.countDocuments(filter)
      ]);
      return { items, total };
    },

    find: scope => model.findOne(activeScope(scope)).lean(),

    update: ({ restaurantId, id, version, patch }) => model.findOneAndUpdate(
      { ...activeScope({ restaurantId, id }), __v: version },
      { $set: patch, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true }
    ).lean(),

    archive: ({ restaurantId, id, now }) => model.findOneAndUpdate(
      activeScope({ restaurantId, id }),
      { $set: { archivedAt: now, [activeField]: false }, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true }
    ).lean()
  };
}

export function createMongoMenuStore({ categoryModel = Category, productModel = Product } = {}) {
  return {
    categories: collection(categoryModel, 'isActive', ['isActive']),
    products: collection(productModel, 'isAvailable', ['categoryId', 'isAvailable']),

    // Includes archived categories so owners can identify and move products
    // remaining in them. This reference lookup is still tenant scoped.
    findCategoryReferences: ({ restaurantId, ids }) => categoryModel.find({
      ...tenant(restaurantId), _id: { $in: ids }
    }).select('_id name archivedAt isActive').lean()
  };
}
