import { Restaurant, Category, Product, User } from '../models/index.js';

export const MAX_PUBLIC_CATEGORIES = 100;
export const MAX_PUBLIC_PRODUCTS = 2000;

function ownerScope({ ownerId, restaurantId }) {
  if ([ownerId, restaurantId].some(id => typeof id !== 'string' || !/^[a-fA-F0-9]{24}$/.test(id))) {
    throw new Error('Verified owner and restaurant scope are required');
  }
  return { _id: restaurantId, ownerId, archivedAt: null };
}

function tenant(restaurantId) {
  if (typeof restaurantId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(restaurantId)) {
    throw new Error('Verified restaurant scope is required');
  }
  return { restaurantId };
}

export function createMongoPublishingStore({
  restaurantModel = Restaurant, categoryModel = Category, productModel = Product, userModel = User
} = {}) {
  return {
    findOwned: scope => restaurantModel.findOne(ownerScope(scope)).lean(),

    updateSettings: ({ ownerId, restaurantId, settings }) => restaurantModel.findOneAndUpdate(
      ownerScope({ ownerId, restaurantId }),
      {
        $set: Object.fromEntries(Object.entries(settings).map(([key, value]) => [`menuSettings.${key}`, value])),
        $inc: { __v: 1 }
      },
      { returnDocument: 'after', runValidators: true }
    ).lean(),

    publish: ({ ownerId, restaurantId, now }) => restaurantModel.findOneAndUpdate(
      { ...ownerScope({ ownerId, restaurantId }), status: 'active', platformSuspendedAt: null, publishedAt: null },
      { $set: { publishedAt: now }, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true }
    ).lean(),

    unpublish: ({ ownerId, restaurantId }) => restaurantModel.findOneAndUpdate(
      ownerScope({ ownerId, restaurantId }),
      { $set: { publishedAt: null }, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true }
    ).lean(),

    async findPublished(slug) {
      const restaurant = await restaurantModel.findOne({
        slug, status: 'active', archivedAt: null, platformSuspendedAt: null, publishedAt: { $type: 'date' }
      }).select('name slug currency defaultLocale enabledLocales description phone address menuSettings publishedAt status ownerId').lean();
      if (!restaurant || !await userModel.exists({ _id: restaurant.ownerId, role: 'owner', status: 'active' })) return null;
      return restaurant;
    },

    async loadVisibleMenu({ restaurantId, showUnavailableProducts }) {
      const scope = tenant(restaurantId);
      // First select only active categories of this restaurant, then use their
      // identifiers plus the same tenant scope when loading products.
      const categories = await categoryModel.find({
        ...scope, archivedAt: null, isActive: true
      }).select('_id name sortOrder').sort({ sortOrder: 1, _id: 1 }).limit(MAX_PUBLIC_CATEGORIES + 1).lean();

      if (categories.length > MAX_PUBLIC_CATEGORIES || categories.length === 0) {
        return { categories, products: [] };
      }

      const filter = { ...scope, archivedAt: null, categoryId: { $in: categories.map(category => category._id) } };
      if (!showUnavailableProducts) filter.isAvailable = true;
      const products = await productModel.find(filter)
        .select('_id categoryId name description priceMinor imageUrl sortOrder isAvailable')
        .sort({ sortOrder: 1, _id: 1 }).limit(MAX_PUBLIC_PRODUCTS + 1).lean();
      return { categories, products };
    }
  };
}
