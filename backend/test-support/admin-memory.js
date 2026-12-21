import { randomBytes } from 'node:crypto';
const clone = structuredClone;

export function memoryAdminStore(authStore, restaurants, subscriptionStore) {
  const events = new Map();
  const owners = () => [...authStore.users.values()].filter(user => user.role === 'owner');
  const shops = () => [...restaurants.values()];
  const paginate = (rows, { page, limit }) => ({ items: clone(rows.slice((page - 1) * limit, page * limit)), total: rows.length });
  const search = (value, text) => !text || value.toLowerCase().startsWith(text.toLowerCase());
  const matches = (input, value) => input === undefined || input === value;

  return {
    events,
    transaction(ownerId, operation) {
      return subscriptionStore.runOwnerTransaction(ownerId, async ({ session, account }) => {
        const snapshots = [authStore.users, authStore.sessions, restaurants, events].map(map => [map, clone(map)]);
        try { return await operation(session, account); }
        catch (err) {
          for (const [map, copy] of snapshots) {
            map.clear(); for (const [key, value] of copy) map.set(key, value);
          }
          throw err;
        }
      });
    },
    async overview(now) {
      const users = owners(), live = shops().filter(item => !item.archivedAt);
      const activePaid = code => [...subscriptionStore.accounts.values()].filter(row => row.planCode === code && row.periodEnd > now).length;
      return {
        owners: { total: users.length, active: users.filter(row => row.status === 'active').length, inactive: users.filter(row => row.status === 'inactive').length },
        restaurants: { total: live.length, active: live.filter(row => row.status === 'active').length,
          inactive: live.filter(row => row.status === 'inactive').length,
          moderated: live.filter(row => row.platformSuspendedAt).length, markedPublished: live.filter(row => row.publishedAt).length,
          archived: shops().filter(row => row.archivedAt).length },
        subscriptions: { basicActive: activePaid('basic'), proActive: activePaid('pro') }
      };
    },
    async listOwners(query) {
      return paginate(owners().filter(row => matches(query.status, row.status) &&
        (search(row.name, query.search) || search(row.email, query.search))), query);
    },
    async findOwner(ownerId) {
      const user = authStore.users.get(ownerId);
      return user?.role === 'owner' ? clone(user) : null;
    },
    async findSubscriptions(ids) { return clone([...subscriptionStore.accounts.values()].filter(row => ids.includes(row.ownerId))); },
    async countOwnedRestaurants(ownerId) { return shops().filter(row => row.ownerId === ownerId && !row.archivedAt).length; },
    async updateOwnerStatus({ ownerId, previousStatus, status }) {
      const user = authStore.users.get(ownerId);
      if (user?.role !== 'owner' || user.status !== previousStatus) return null;
      user.status = status;
      return clone(user);
    },
    async revokeAllSessions({ ownerId, now }) {
      for (const session of authStore.sessions.values()) if (session.userId === ownerId && !session.revokedAt) session.revokedAt = now;
    },
    async listRestaurants(query) {
      return paginate(shops().filter(row => Boolean(row.archivedAt) === query.archived &&
        matches(query.status, row.status) && matches(query.ownerId, row.ownerId) &&
        matches(query.moderation, row.platformSuspendedAt ? 'suspended' : 'normal') &&
        (search(row.name, query.search) || search(row.slug, query.search))), query);
    },
    async findRestaurant({ restaurantId, ownerId, live }) {
      const row = restaurants.get(restaurantId);
      return row && (!live || !row.archivedAt) && matches(ownerId, row.ownerId) ? clone(row) : null;
    },
    async updateModeration({ restaurantId, ownerId, platformSuspendedAt }) {
      const row = restaurants.get(restaurantId);
      if (!row || row.archivedAt || row.ownerId !== ownerId) return null;
      row.platformSuspendedAt = platformSuspendedAt;
      row.__v++;
      return clone(row);
    },
    updateSubscription: args => subscriptionStore.updateAccount(args),
    async createAudit(event) {
      const row = { ...clone(event), _id: randomBytes(12).toString('hex') };
      events.set(row._id, row);
      return clone(row);
    },
    async listAudit(query) {
      return paginate([...events.values()].reverse().filter(row => matches(query.action, row.action) && matches(query.targetId, row.targetId)), query);
    }
  };
}
