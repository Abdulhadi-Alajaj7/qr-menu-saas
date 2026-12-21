import { User, Restaurant, Subscription, RefreshSession, AdminAudit } from '../models/index.js';
import { createMongoSubscriptionStore } from './subscription.store.js';

const OWNER_FIELDS = 'name email role status createdAt updatedAt';
const RESTAURANT_FIELDS = 'ownerId name slug status platformSuspendedAt publishedAt archivedAt currency createdAt updatedAt';
const SUB_FIELDS = 'ownerId planCode activationSource periodStart periodEnd cancelAtPeriodEnd';
const ID = /^[a-f0-9]{24}$/i;

function id(value) {
  if (typeof value !== 'string' || !ID.test(value)) throw new Error('Verified identifier required');
  return value.toLowerCase();
}

// Literal prefix search, never a caller-supplied regular expression.
function prefix(value) {
  return new RegExp('^' + value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}

function withSession(query, session) {
  return session ? query.session(session) : query;
}

async function list(model, filter, fields, { page, limit }) {
  const [items, total] = await Promise.all([
    model.find(filter).select(fields).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    model.countDocuments(filter)
  ]);
  return { items, total };
}

export function createMongoAdminStore({
  userModel = User, restaurantModel = Restaurant, subscriptionModel = Subscription,
  sessionModel = RefreshSession, auditModel = AdminAudit, subscriptionStore = createMongoSubscriptionStore()
} = {}) {
  const ownerScope = ownerId => ({ _id: id(ownerId), role: 'owner' });
  return {
    transaction: (ownerId, operation) => subscriptionStore.runOwnerTransaction(id(ownerId), ({ session, account }) => operation(session, account)),
    async overview(now) {
      const live = { archivedAt: null };
      const [ownersActive, ownersInactive, active, inactive, moderated, markedPublished, archived, basicActive, proActive] =
        await Promise.all([
          userModel.countDocuments({ role: 'owner', status: 'active' }),
          userModel.countDocuments({ role: 'owner', status: 'inactive' }),
          restaurantModel.countDocuments({ ...live, status: 'active' }),
          restaurantModel.countDocuments({ ...live, status: 'inactive' }),
          restaurantModel.countDocuments({ ...live, platformSuspendedAt: { $type: 'date' } }),
          restaurantModel.countDocuments({ ...live, publishedAt: { $type: 'date' } }),
          restaurantModel.countDocuments({ archivedAt: { $type: 'date' } }),
          subscriptionModel.countDocuments({ planCode: 'basic', periodEnd: { $gt: now } }),
          subscriptionModel.countDocuments({ planCode: 'pro', periodEnd: { $gt: now } })
        ]);
      return {
        owners: { total: ownersActive + ownersInactive, active: ownersActive, inactive: ownersInactive },
        restaurants: { total: active + inactive, active, inactive, moderated, markedPublished, archived },
        subscriptions: { basicActive, proActive }
      };
    },
    listOwners(query) {
      const filter = { role: 'owner' };
      if (query.status) filter.status = query.status;
      if (query.search) filter.$or = [{ name: prefix(query.search) }, { email: prefix(query.search) }];
      return list(userModel, filter, OWNER_FIELDS, query);
    },
    findOwner: (ownerId, session) => withSession(userModel.findOne(ownerScope(ownerId)).select(OWNER_FIELDS), session).lean(),
    findSubscriptions: ownerIds => subscriptionModel.find({ ownerId: { $in: ownerIds.map(id) } }).select(SUB_FIELDS).lean(),
    countOwnedRestaurants: ownerId => restaurantModel.countDocuments({ ownerId: id(ownerId), archivedAt: null }),
    updateOwnerStatus: ({ ownerId, previousStatus, status, session }) => userModel.findOneAndUpdate(
      { ...ownerScope(ownerId), status: previousStatus },
      { $set: { status }, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true, session }
    ).select(OWNER_FIELDS).lean(),
    revokeAllSessions: ({ ownerId, now, session }) => sessionModel.updateMany(
      { userId: id(ownerId), revokedAt: null }, { $set: { revokedAt: now } }, { session }
    ),
    listRestaurants(query) {
      const filter = { archivedAt: query.archived ? { $type: 'date' } : null };
      if (query.status) filter.status = query.status;
      if (query.ownerId) filter.ownerId = id(query.ownerId);
      if (query.moderation) filter.platformSuspendedAt = query.moderation === 'suspended' ? { $type: 'date' } : null;
      if (query.search) filter.$or = [{ name: prefix(query.search) }, { slug: prefix(query.search) }];
      return list(restaurantModel, filter, RESTAURANT_FIELDS, query);
    },
    findRestaurant({ restaurantId, ownerId, live = false, session }) {
      const filter = { _id: id(restaurantId) };
      if (ownerId) filter.ownerId = id(ownerId);
      if (live) filter.archivedAt = null;
      return withSession(restaurantModel.findOne(filter).select(RESTAURANT_FIELDS), session).lean();
    },
    updateModeration: ({ restaurantId, ownerId, platformSuspendedAt, session }) => restaurantModel.findOneAndUpdate(
      { _id: id(restaurantId), ownerId: id(ownerId), archivedAt: null },
      { $set: { platformSuspendedAt }, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true, session }
    ).select(RESTAURANT_FIELDS).lean(),
    updateSubscription: ({ ownerId, patch, session }) => subscriptionStore.updateAccount({ ownerId: id(ownerId), patch, session }),
    async createAudit(event, session) {
      const [entry] = await auditModel.create([event], { session });
      return entry;
    },
    listAudit(query) {
      const filter = {};
      if (query.action) filter.action = query.action;
      if (query.targetId) filter.targetId = id(query.targetId);
      return list(auditModel, filter, 'actorId targetId targetType action before after reason createdAt', query);
    }
  };
}
