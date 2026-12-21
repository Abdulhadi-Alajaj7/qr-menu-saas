import { PLANS, PAID_PLAN_CODES, DEMO_BILLING_MODE } from '../config/plans.js';
import { ApiError } from '../utils/api-error.js';
import { createMongoSubscriptionStore } from './subscription.store.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const restaurantMissing = () => new ApiError(404, 'RESTAURANT_NOT_FOUND', 'Restaurant not found');
const mockDisabled = () => new ApiError(403, 'MOCK_PAYMENTS_DISABLED', 'Simulated checkout is disabled');

export function effectiveSubscription(account, now = Date.now()) {
  const planCode = Object.hasOwn(PLANS, account?.planCode) ? account.planCode : 'free';
  const paid = planCode !== 'free';
  const end = account?.periodEnd ? new Date(account.periodEnd) : null;
  const active = paid && end && Number(end) > now;
  return {
    planCode,
    activationSource: account?.activationSource ?? (paid ? 'mock' : 'free'),
    effectivePlanCode: active ? planCode : 'free',
    status: paid ? (active ? 'active' : 'expired') : 'free',
    periodStart: account?.periodStart ?? null,
    periodEnd: account?.periodEnd ?? null,
    cancelAtPeriodEnd: Boolean(account?.cancelAtPeriodEnd)
  };
}

function usage(used, limit) {
  return { used, limit, remaining: Math.max(0, limit - used) };
}

function receiptDto(receipt) {
  return {
    id: String(receipt._id),
    idempotencyKey: receipt.idempotencyKey,
    planCode: receipt.planCode,
    demoAmountMinor: receipt.demoAmountMinor,
    demoCurrency: receipt.demoCurrency,
    mode: 'mock',
    status: 'simulated_success',
    periodStart: receipt.periodStart,
    periodEnd: receipt.periodEnd,
    createdAt: receipt.createdAt
  };
}

export function createSubscriptionService({
  store = createMongoSubscriptionStore(),
  mockPaymentsEnabled = false,
  clock = Date.now
} = {}) {
  function summary(account, now) {
    const subscription = effectiveSubscription(account, now);
    return { subscription, plan: PLANS[subscription.effectivePlanCode] };
  }

  async function requireRestaurant(ownerId, restaurantId, session) {
    if (typeof restaurantId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(restaurantId) ||
        !await store.findOwnedRestaurant({ ownerId, restaurantId, session })) {
      throw restaurantMissing();
    }
  }

  return {
    listPlans() {
      return {
        plans: Object.values(PLANS),
        billingMode: DEMO_BILLING_MODE,
        mockCheckoutEnabled: mockPaymentsEnabled
      };
    },

    async getMine(ownerId) {
      const account = await store.findAccount(ownerId);
      const result = summary(account, clock());
      const used = await store.countRestaurants({ ownerId });
      return { ...result, usage: { restaurants: usage(used, result.plan.limits.restaurants) } };
    },

    async getRestaurantUsage(ownerId, restaurantId) {
      await requireRestaurant(ownerId, restaurantId);
      const result = summary(await store.findAccount(ownerId), clock());
      const categories = await store.countCategories({ restaurantId });
      const products = await store.countProducts({ restaurantId });
      return {
        restaurantId, effectivePlanCode: result.subscription.effectivePlanCode,
        usage: {
          categories: usage(categories, result.plan.limits.categoriesPerRestaurant),
          products: usage(products, result.plan.limits.productsPerRestaurant)
        }
      };
    },

    async withQuota({ ownerId, restaurantId, resource }, operation) {
      if (!['restaurants', 'categories', 'products'].includes(resource)) throw new Error('Unknown quota resource');
      return store.runOwnerTransaction(ownerId, async ({ session, account }) => {
        const { plan } = summary(account, clock());
        let used;
        let limit;
        if (resource === 'restaurants') {
          used = await store.countRestaurants({ ownerId, session });
          limit = plan.limits.restaurants;
        } else {
          await requireRestaurant(ownerId, restaurantId, session);
          if (resource === 'categories') {
            used = await store.countCategories({ restaurantId, session });
            limit = plan.limits.categoriesPerRestaurant;
          } else {
            used = await store.countProducts({ restaurantId, session });
            limit = plan.limits.productsPerRestaurant;
          }
        }
        if (used >= limit) {
          throw new ApiError(409, 'PLAN_LIMIT_REACHED', `Current plan limit reached for ${resource}`);
        }
        // All writes in operation must use the supplied MongoDB session.
        return operation(session);
      });
    },

    async mockCheckout(ownerId, { planCode, idempotencyKey }) {
      if (!mockPaymentsEnabled) throw mockDisabled();
      if (!PAID_PLAN_CODES.includes(planCode) || typeof idempotencyKey !== 'string' ||
          !/^[A-Za-z0-9_-]{8,128}$/.test(idempotencyKey)) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid demo plan or idempotency key');
      }

      return store.runOwnerTransaction(ownerId, async ({ session, account }) => {
        const now = clock();
        const previous = await store.findPayment({ ownerId, idempotencyKey, session });
        if (previous) {
          if (previous.planCode !== planCode) {
            throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', 'Use a new idempotency key for a different plan');
          }
          return { ...summary(account, now), payment: receiptDto(previous), replayed: true };
        }

        const selected = PLANS[planCode];
        const current = effectiveSubscription(account, now);
        const renewing = current.effectivePlanCode === planCode && current.status === 'active';
        const periodStart = renewing && account.periodStart ? new Date(account.periodStart) : new Date(now);
        const paidFrom = renewing ? Number(new Date(account.periodEnd)) : now;
        const periodEnd = new Date(paidFrom + selected.billingDays * DAY_MS);

        const payment = await store.createPayment({
          ownerId, idempotencyKey, planCode,
          demoAmountMinor: selected.demoPriceMinor,
          demoCurrency: selected.demoCurrency,
          periodStart: new Date(paidFrom), periodEnd
        }, session);

        const updated = await store.updateAccount({
          ownerId, session,
          patch: { planCode, activationSource: 'mock', periodStart, periodEnd, cancelAtPeriodEnd: false }
        });
        if (!updated) throw new Error('Subscription update failed');
        return { ...summary(updated, now), payment: receiptDto(payment), replayed: false };
      });
    },

    async cancel(ownerId) {
      return store.runOwnerTransaction(ownerId, async ({ session, account }) => {
        const now = clock();
        if (effectiveSubscription(account, now).status !== 'active' || account.cancelAtPeriodEnd) {
          return summary(account, now);
        }
        const updated = await store.updateAccount({
          ownerId, session, patch: { cancelAtPeriodEnd: true }
        });
        if (!updated) throw new Error('Subscription update failed');
        return summary(updated, now);
      });
    }
  };
}
