import { ApiError } from '../utils/api-error.js';
import { SUPPORTED_LOCALES } from '../models/shared.js';
import { createMongoMenuStore } from './menu.store.js';

const ID = /^[a-fA-F0-9]{24}$/;
const notFound = type => new ApiError(404, `${type.toUpperCase()}_NOT_FOUND`, `${type} not found`);
const invalid = message => new ApiError(400, 'VALIDATION_ERROR', message);

function translationObject(value) {
  return Object.fromEntries(
    SUPPORTED_LOCALES.flatMap(locale =>
      typeof value?.[locale] === 'string' && value[locale].trim() ? [[locale, value[locale]]] : []
    )
  );
}

function mergeTranslations(previous, updates, required) {
  const result = translationObject(previous);
  if (updates === null) return null;
  for (const locale of SUPPORTED_LOCALES) {
    if (!Object.hasOwn(updates, locale)) continue;
    if (updates[locale] === null) delete result[locale];
    else result[locale] = updates[locale];
  }
  if (required && Object.keys(result).length === 0) throw invalid('At least one name translation is required');
  return Object.keys(result).length ? result : null;
}

function categoryDto(item) {
  return {
    id: String(item._id),
    name: translationObject(item.name),
    sortOrder: item.sortOrder,
    isActive: item.isActive,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt
  };
}

function categoryState(category) {
  if (!category) return 'missing';
  if (category.archivedAt) return 'archived';
  return category.isActive ? 'active' : 'inactive';
}

function productDto(item, category, currency) {
  const description = translationObject(item.description);
  return {
    id: String(item._id),
    categoryId: String(item.categoryId),
    categoryName: category ? translationObject(category.name) : null,
    categoryStatus: categoryState(category),
    name: translationObject(item.name),
    description: Object.keys(description).length ? description : null,
    priceMinor: item.priceMinor,
    currency,
    imageUrl: item.imageUrl ?? null,
    sortOrder: item.sortOrder,
    isAvailable: item.isAvailable,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt
  };
}

function pageInfo(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

function pick(data, keys) {
  return Object.fromEntries(keys.filter(key => Object.hasOwn(data, key)).map(key => [key, data[key]]));
}

export function createMenuService({ store = createMongoMenuStore(), clock = Date.now } = {}) {
  async function find(collection, type, restaurantId, id, session) {
    if (typeof id !== 'string' || !ID.test(id)) throw notFound(type);
    const item = await collection.find({ restaurantId, id: id.toLowerCase(), session });
    if (!item) throw notFound(type);
    return item;
  }

  const readCategory = (restaurantId, id, session) => find(store.categories, 'Category', restaurantId, id, session);
  const readProduct = (restaurantId, id) => find(store.products, 'Product', restaurantId, id);

  async function update(collection, type, restaurantId, id, previous, patch) {
    const updated = await collection.update({ restaurantId, id: id.toLowerCase(), version: previous.__v, patch });
    if (!updated) {
      await find(collection, type, restaurantId, id);
      throw new ApiError(409, `${type.toUpperCase()}_CHANGED`, `${type} changed; reload and retry`);
    }
    return updated;
  }

  async function archive(collection, type, restaurantId, id) {
    if (typeof id !== 'string' || !ID.test(id)) throw notFound(type);
    if (!await collection.archive({ restaurantId, id: id.toLowerCase(), now: new Date(clock()) })) {
      throw notFound(type);
    }
  }

  async function categoriesFor(restaurantId, products, session) {
    const ids = [...new Set(products.map(product => String(product.categoryId)))];
    if (!ids.length) return new Map();
    const categories = await store.findCategoryReferences({ restaurantId, ids, session });
    return new Map(categories.map(category => [String(category._id), category]));
  }

  async function oneProduct(restaurant, product, session) {
    const categories = await categoriesFor(restaurant.id, [product], session);
    return productDto(product, categories.get(String(product.categoryId)), restaurant.currency);
  }

  return {
    async createCategory(restaurant, input, { session } = {}) {
      const category = await store.categories.create(restaurant.id, {
        name: input.name,
        ...pick(input, ['sortOrder', 'isActive'])
      }, session);
      return categoryDto(category);
    },

    async listCategories(restaurant, query) {
      const { items, total } = await store.categories.list({ ...query, restaurantId: restaurant.id });
      return { categories: items.map(categoryDto), pagination: pageInfo(query.page, query.limit, total) };
    },

    async getCategory(restaurant, id) {
      return categoryDto(await readCategory(restaurant.id, id));
    },

    async updateCategory(restaurant, id, input) {
      const previous = await readCategory(restaurant.id, id);
      const patch = pick(input, ['sortOrder', 'isActive']);
      if (Object.hasOwn(input, 'name')) patch.name = mergeTranslations(previous.name, input.name, true);
      return categoryDto(await update(store.categories, 'Category', restaurant.id, id, previous, patch));
    },

    async archiveCategory(restaurant, id) {
      // Products stay recoverable in the owner API and can be reassigned.
      // Customer-facing menus must never include products under archived categories.
      await archive(store.categories, 'Category', restaurant.id, id);
    },

    async createProduct(restaurant, input, { session } = {}) {
      // A genuine category owned by this restaurant, never an arbitrary reference.
      const category = await readCategory(restaurant.id, input.categoryId, session);
      const product = await store.products.create(restaurant.id, {
        categoryId: String(category._id),
        name: input.name,
        priceMinor: input.priceMinor,
        ...pick(input, ['description', 'imageUrl', 'sortOrder', 'isAvailable'])
      }, session);
      return oneProduct(restaurant, product, session);
    },

    async listProducts(restaurant, query) {
      const { items, total } = await store.products.list({ ...query, restaurantId: restaurant.id });
      const categories = await categoriesFor(restaurant.id, items);
      return {
        products: items.map(product => productDto(product, categories.get(String(product.categoryId)), restaurant.currency)),
        pagination: pageInfo(query.page, query.limit, total)
      };
    },

    async getProduct(restaurant, id) {
      return oneProduct(restaurant, await readProduct(restaurant.id, id));
    },

    async updateProduct(restaurant, id, input) {
      const previous = await readProduct(restaurant.id, id);
      const patch = pick(input, ['priceMinor', 'imageUrl', 'sortOrder', 'isAvailable']);
      if (Object.hasOwn(input, 'categoryId')) {
        const category = await readCategory(restaurant.id, input.categoryId);
        patch.categoryId = String(category._id);
      }
      if (Object.hasOwn(input, 'name')) patch.name = mergeTranslations(previous.name, input.name, true);
      if (Object.hasOwn(input, 'description')) patch.description = mergeTranslations(previous.description, input.description, false);
      return oneProduct(restaurant, await update(store.products, 'Product', restaurant.id, id, previous, patch));
    },

    async archiveProduct(restaurant, id) {
      await archive(store.products, 'Product', restaurant.id, id);
    }
  };
}
