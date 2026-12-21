import { ApiError } from '../utils/api-error.js';
import { effectiveSubscription } from './subscription.service.js';
import { createMongoAdminStore } from './admin.store.js';
import { assignmentInput, moderationInput, statusInput } from '../middleware/admin-validation.js';

const ID = /^[a-f0-9]{24}$/i;
const DAY_MS = 86400000;
const notFound = type => new ApiError(404, type.toUpperCase() + '_NOT_FOUND', type + ' not found');

function verifiedId(value, type) {
  if (typeof value !== 'string' || !ID.test(value)) throw notFound(type);
  return value.toLowerCase();
}

function ownerDto(user, subscription, now) {
  return {
    id: String(user._id), name: user.name, email: user.email, status: user.status, role: user.role,
    createdAt: user.createdAt ?? null, updatedAt: user.updatedAt ?? null,
    subscription: effectiveSubscription(subscription, now)
  };
}

function restaurantDto(restaurant) {
  return {
    id: String(restaurant._id), ownerId: String(restaurant.ownerId), name: restaurant.name, slug: restaurant.slug,
    currency: restaurant.currency, status: restaurant.status, platformSuspendedAt: restaurant.platformSuspendedAt ?? null,
    archivedAt: restaurant.archivedAt ?? null, publishedAt: restaurant.publishedAt ?? null,
    createdAt: restaurant.createdAt ?? null, updatedAt: restaurant.updatedAt ?? null
  };
}

function subscriptionState(account) {
  return {
    planCode: account?.planCode ?? 'free',
    activationSource: account?.activationSource ?? (account?.planCode && account.planCode !== 'free' ? 'mock' : 'free'),
    periodStart: account?.periodStart ?? null,
    periodEnd: account?.periodEnd ?? null,
    cancelAtPeriodEnd: Boolean(account?.cancelAtPeriodEnd)
  };
}

function auditState(value) {
  const state = typeof value?.toObject === 'function' ? value.toObject() : value;
  return Object.fromEntries(['status', 'platformSuspendedAt', 'planCode', 'activationSource', 'periodStart', 'periodEnd', 'cancelAtPeriodEnd']
    .filter(key => state && Object.hasOwn(state, key)).map(key => [key, state[key]]));
}

function auditDto(audit) {
  return {
    id: String(audit._id), actorId: String(audit.actorId), targetType: audit.targetType,
    targetId: String(audit.targetId), action: audit.action, reason: audit.reason,
    before: auditState(audit.before), after: auditState(audit.after), createdAt: audit.createdAt
  };
}

function page(query, total) {
  return { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) };
}

export function createAdminService({ store = createMongoAdminStore(), clock = Date.now } = {}) {
  async function readOwner(ownerId, session) {
    const owner = await store.findOwner(verifiedId(ownerId, 'Owner'), session);
    if (!owner || owner.role !== 'owner') throw notFound('Owner');
    return owner;
  }

  async function readRestaurant(restaurantId, options = {}) {
    const restaurant = await store.findRestaurant({ restaurantId: verifiedId(restaurantId, 'Restaurant'), ...options });
    if (!restaurant) throw notFound('Restaurant');
    return restaurant;
  }

  function record(actorId, targetId, targetType, action, reason, before, after, now, session) {
    return store.createAudit({
      actorId: verifiedId(actorId, 'Administrator'), targetId, targetType, action, reason,
      before, after, createdAt: now
    }, session);
  }

  return {
    overview: () => store.overview(new Date(clock())),

    async listOwners(query) {
      const { items, total } = await store.listOwners(query);
      const subscriptions = items.length ? await store.findSubscriptions(items.map(item => String(item._id))) : [];
      const byOwner = new Map(subscriptions.map(sub => [String(sub.ownerId), sub]));
      const now = clock();
      return { owners: items.map(item => ownerDto(item, byOwner.get(String(item._id)), now)), pagination: page(query, total) };
    },

    async getOwner(ownerId) {
      const user = await readOwner(ownerId);
      const [subscriptions, restaurantCount] = await Promise.all([
        store.findSubscriptions([String(user._id)]), store.countOwnedRestaurants(String(user._id))
      ]);
      return { owner: ownerDto(user, subscriptions[0], clock()), restaurantCount };
    },

    async listRestaurants(query) {
      const { items, total } = await store.listRestaurants(query);
      return { restaurants: items.map(restaurantDto), pagination: page(query, total) };
    },

    async getRestaurant(restaurantId) {
      return { restaurant: restaurantDto(await readRestaurant(restaurantId)) };
    },

    async setOwnerStatus(actorId, ownerId, input) {
      const request = statusInput(input);
      ownerId = verifiedId(ownerId, 'Owner');
      await readOwner(ownerId); // Do not create a lock account for invalid or privileged targets.
      return store.transaction(ownerId, async (session, account) => {
        const owner = await readOwner(ownerId, session);
        if (owner.status === request.status) return { owner: ownerDto(owner, account, clock()), changed: false };
        const now = new Date(clock());
        const updated = await store.updateOwnerStatus({ ownerId, previousStatus: owner.status, status: request.status, session });
        if (!updated) throw notFound('Owner');
        // Revoking again upon reactivation ensures old credentials cannot be
        // revived by flipping the account status back to active.
        await store.revokeAllSessions({ ownerId, now, session });
        const audit = await record(actorId, ownerId, 'owner', 'owner_status_changed', request.reason,
          { status: owner.status }, { status: updated.status }, now, session);
        return { owner: ownerDto(updated, account, now), changed: true, auditId: String(audit._id) };
      });
    },

    async setRestaurantModeration(actorId, restaurantId, input) {
      const request = moderationInput(input);
      restaurantId = verifiedId(restaurantId, 'Restaurant');
      const current = await readRestaurant(restaurantId, { live: true });
      const ownerId = String(current.ownerId);
      await readOwner(ownerId);
      return store.transaction(ownerId, async session => {
        const restaurant = await readRestaurant(restaurantId, { live: true, ownerId, session });
        if (Boolean(restaurant.platformSuspendedAt) === request.suspended) {
          return { restaurant: restaurantDto(restaurant), changed: false };
        }
        const now = new Date(clock());
        const updated = await store.updateModeration({
          restaurantId, ownerId, platformSuspendedAt: request.suspended ? now : null, session
        });
        if (!updated) throw notFound('Restaurant');
        const audit = await record(actorId, restaurantId, 'restaurant', 'restaurant_moderation_changed', request.reason,
          { platformSuspendedAt: restaurant.platformSuspendedAt ?? null },
          { platformSuspendedAt: updated.platformSuspendedAt ?? null }, now, session);
        return { restaurant: restaurantDto(updated), changed: true, auditId: String(audit._id) };
      });
    },

    async assignSubscription(actorId, ownerId, input) {
      const request = assignmentInput(input);
      ownerId = verifiedId(ownerId, 'Owner');
      await readOwner(ownerId);
      return store.transaction(ownerId, async (session, account) => {
        await readOwner(ownerId, session);
        const now = new Date(clock());
        const patch = {
          planCode: request.planCode, activationSource: 'admin', periodStart: now,
          periodEnd: request.planCode === 'free' ? null : new Date(now.getTime() + request.days * DAY_MS),
          cancelAtPeriodEnd: false
        };
        const updated = await store.updateSubscription({ ownerId, patch, session });
        if (!updated) throw notFound('Owner');
        const audit = await record(actorId, ownerId, 'subscription', 'subscription_assigned', request.reason,
          subscriptionState(account), subscriptionState(updated), now, session);
        // No fake receipt, charge, refund or payment provider call.
        return { subscription: effectiveSubscription(updated, now), auditId: String(audit._id) };
      });
    },

    async listAudit(query) {
      const { items, total } = await store.listAudit(query);
      return { events: items.map(auditDto), pagination: page(query, total) };
    }
  };
}
