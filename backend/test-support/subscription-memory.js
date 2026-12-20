import { randomBytes } from 'node:crypto';

// Test repository: serializes callbacks per owner. The actual repository uses
// a MongoDB transaction with a write to the unique subscription record.
export function memorySubscriptionStore(
  restaurants = new Map(), categories = new Map(), products = new Map()
) {
  const accounts = new Map();
  const payments = new Map();
  const locks = new Map();
  const receiptKey = (ownerId, idempotencyKey) => ownerId + ':' + idempotencyKey;

  function seedPaid(ownerId, planCode = 'pro', periodEnd = new Date(Date.now() + 30 * 86400000)) {
    accounts.set(ownerId, { ownerId, planCode, periodStart: new Date(), periodEnd, cancelAtPeriodEnd: false, revision: 0 });
  }

  return {
    accounts, payments, seedPaid,
    async findAccount(ownerId) {
      return structuredClone(accounts.get(ownerId) ?? null);
    },
    async runOwnerTransaction(ownerId, operation) {
      const before = locks.get(ownerId) ?? Promise.resolve();
      let release;
      const current = new Promise(resolve => { release = resolve; });
      locks.set(ownerId, current);
      await before;
      const existing = structuredClone(accounts.get(ownerId) ?? null);
      const oldPayments = [...payments.entries()].filter(([, payment]) => payment.ownerId === ownerId)
        .map(([key, payment]) => [key, structuredClone(payment)]);
      try {
        if (!accounts.has(ownerId)) {
          accounts.set(ownerId, { ownerId, planCode: 'free', periodStart: new Date(), periodEnd: null, cancelAtPeriodEnd: false, revision: 0 });
        }
        const account = accounts.get(ownerId);
        account.revision++;
        return await operation({ session: { ownerId }, account: structuredClone(account) });
      } catch (error) {
        if (existing) accounts.set(ownerId, existing);
        else accounts.delete(ownerId);
        for (const [key, payment] of payments) if (payment.ownerId === ownerId) payments.delete(key);
        for (const [key, payment] of oldPayments) payments.set(key, payment);
        throw error;
      } finally {
        release();
        if (locks.get(ownerId) === current) locks.delete(ownerId);
      }
    },
    async countRestaurants({ ownerId }) {
      return [...restaurants.values()].filter(item => item.ownerId === ownerId && !item.archivedAt).length;
    },
    async findOwnedRestaurant({ ownerId, restaurantId }) {
      const item = restaurants.get(restaurantId);
      return item && item.ownerId === ownerId && !item.archivedAt ? { _id: item._id } : null;
    },
    async countCategories({ restaurantId }) {
      return [...categories.values()].filter(item => item.restaurantId === restaurantId && !item.archivedAt).length;
    },
    async countProducts({ restaurantId }) {
      return [...products.values()].filter(item => item.restaurantId === restaurantId && !item.archivedAt).length;
    },
    async findPayment({ ownerId, idempotencyKey }) {
      return structuredClone(payments.get(receiptKey(ownerId, idempotencyKey)) ?? null);
    },
    async createPayment(data) {
      const key = receiptKey(data.ownerId, data.idempotencyKey);
      if (payments.has(key)) throw Object.assign(new Error('Duplicate idempotency key'), { code: 11000 });
      const payment = { ...data, _id: randomBytes(12).toString('hex'), createdAt: new Date(), mode: 'mock', status: 'simulated_success' };
      payments.set(key, payment);
      return structuredClone(payment);
    },
    async updateAccount({ ownerId, patch }) {
      const account = accounts.get(ownerId);
      if (!account) return null;
      Object.assign(account, structuredClone(patch));
      return structuredClone(account);
    }
  };
}
