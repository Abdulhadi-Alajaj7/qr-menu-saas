import { ApiError } from '../utils/api-error.js';
import { validateLocalePair } from '../middleware/restaurant-validation.js';
import { createMongoRestaurantStore } from './restaurant.store.js';

const ID = /^[a-fA-F0-9]{24}$/;
const notFound = () => new ApiError(404, 'RESTAURANT_NOT_FOUND', 'Restaurant not found');

function serialized(restaurant) {
  return {
    id: String(restaurant._id),
    name: restaurant.name,
    slug: restaurant.slug,
    currency: restaurant.currency,
    defaultLocale: restaurant.defaultLocale,
    enabledLocales: restaurant.enabledLocales,
    description: restaurant.description ?? null,
    phone: restaurant.phone ?? null,
    address: restaurant.address ?? null,
    status: restaurant.status,
    platformSuspendedAt: restaurant.platformSuspendedAt ?? null,
    createdAt: restaurant.createdAt,
    updatedAt: restaurant.updatedAt
  };
}

export function createRestaurantService({ store = createMongoRestaurantStore(), clock = Date.now } = {}) {
  async function readOwned(ownerId, id) {
    // A missing or foreign ID gets the same response. Never look up by ID alone.
    if (typeof id !== 'string' || !ID.test(id)) throw notFound();
    const result = await store.findOwned({ ownerId, id });
    if (!result) throw notFound();
    return result;
  }

  return {
    async create(ownerId, input, { session } = {}) {
      try {
        // Explicit allowlist provides a second boundary if called outside HTTP.
        const restaurant = await store.create({
          ownerId,
          name: input.name,
          slug: input.slug,
          currency: input.currency,
          defaultLocale: input.defaultLocale,
          enabledLocales: input.enabledLocales,
          description: input.description ?? null,
          phone: input.phone ?? null,
          address: input.address ?? null,
          status: 'active',
          archivedAt: null
        }, session);
        return serialized(restaurant);
      } catch (error) {
        if (error?.code === 11000) throw new ApiError(409, 'SLUG_IN_USE', 'Restaurant slug already exists');
        throw error;
      }
    },

    async listOwned(ownerId, { page, limit, status }) {
      const { items, total } = await store.listOwned({ ownerId, page, limit, status });
      return {
        restaurants: items.map(serialized),
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
      };
    },

    async getOwned(ownerId, id) {
      return serialized(await readOwned(ownerId, id));
    },

    async updateOwned(ownerId, id, input) {
      const previous = await readOwned(ownerId, id);
      const patch = {};
      for (const field of ['name', 'description', 'phone', 'address', 'status']) {
        if (Object.hasOwn(input, field)) patch[field] = input[field];
      }

      if (Object.hasOwn(input, 'defaultLocale') || Object.hasOwn(input, 'enabledLocales')) {
        patch.defaultLocale = input.defaultLocale ?? previous.defaultLocale;
        patch.enabledLocales = input.enabledLocales ?? [...previous.enabledLocales];
        validateLocalePair(patch.defaultLocale, patch.enabledLocales);
      }

      const updated = await store.updateOwned({
        ownerId, id, version: previous.__v, patch
      });
      if (!updated) {
        // Archived/deleted/foreign restaurants remain indistinguishable from missing.
        await readOwned(ownerId, id);
        throw new ApiError(409, 'RESTAURANT_CHANGED', 'Restaurant changed; reload and retry');
      }
      return serialized(updated);
    },

    async archiveOwned(ownerId, id) {
      if (typeof id !== 'string' || !ID.test(id)) throw notFound();
      const archived = await store.archiveOwned({ ownerId, id, now: new Date(clock()) });
      if (!archived) throw notFound();
    }
  };
}
