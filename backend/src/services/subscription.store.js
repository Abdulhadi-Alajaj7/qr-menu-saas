import mongoose from 'mongoose';
import { Subscription, MockPayment, Restaurant, Category, Product } from '../models/index.js';

function ownerScope(ownerId) {
  if (typeof ownerId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(ownerId)) {
    throw new Error('Verified subscription owner scope is required');
  }
  return { ownerId };
}

function verifiedRestaurantId(restaurantId) {
  if (typeof restaurantId !== 'string' || !/^[a-fA-F0-9]{24}$/.test(restaurantId)) {
    throw new Error('Verified restaurant scope is required');
  }
  return restaurantId;
}

function restaurantScope(ownerId, restaurantId) {
  return { ...ownerScope(ownerId), _id: verifiedRestaurantId(restaurantId), archivedAt: null };
}

function withSession(query, session) {
  return session ? query.session(session) : query;
}

export function createMongoSubscriptionStore({
  connection = mongoose.connection,
  subscriptionModel = Subscription,
  paymentModel = MockPayment,
  restaurantModel = Restaurant,
  categoryModel = Category,
  productModel = Product
} = {}) {
  async function ensureAccount(ownerId) {
    const filter = ownerScope(ownerId);
    if (await subscriptionModel.findOne(filter).select('_id').lean()) return;
    try {
      await subscriptionModel.create({ ...filter, planCode: 'free' });
    } catch (error) {
      // The unique owner index handles simultaneous first use.
      if (error?.code !== 11000) throw error;
    }
  }

  return {
    findAccount: ownerId => subscriptionModel.findOne(ownerScope(ownerId)).lean(),

    /**
     * Every quota-increasing mutation and simulated billing mutation first
     * writes the SAME subscription document in the transaction. Competing
     * transactions for an owner therefore conflict/retry; counting and resource
     * creation happen in the same session, not in an outside check-then-write.
     */
    async runOwnerTransaction(ownerId, operation) {
      const filter = ownerScope(ownerId);
      await ensureAccount(ownerId);
      return connection.transaction(async session => {
        const account = await subscriptionModel.findOneAndUpdate(
          filter, { $inc: { revision: 1 } },
          { returnDocument: 'after', session }
        ).lean();
        if (!account) throw new Error('Subscription account missing');
        return operation({ session, account });
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    },

    countRestaurants: ({ ownerId, session }) => withSession(
      restaurantModel.countDocuments({ ...ownerScope(ownerId), archivedAt: null }), session
    ),

    findOwnedRestaurant: ({ ownerId, restaurantId, session }) => withSession(
      restaurantModel.findOne(restaurantScope(ownerId, restaurantId)).select('_id'), session
    ).lean(),

    countCategories: ({ restaurantId, session }) => withSession(
      categoryModel.countDocuments({ restaurantId: verifiedRestaurantId(restaurantId), archivedAt: null }), session
    ),

    countProducts: ({ restaurantId, session }) => withSession(
      productModel.countDocuments({ restaurantId: verifiedRestaurantId(restaurantId), archivedAt: null }), session
    ),

    findPayment: ({ ownerId, idempotencyKey, session }) => withSession(
      paymentModel.findOne({ ...ownerScope(ownerId), idempotencyKey }), session
    ).lean(),

    async createPayment(data, session) {
      const [receipt] = await paymentModel.create([{ ...data, ...ownerScope(data.ownerId), mode: 'mock', status: 'simulated_success' }], { session });
      return receipt;
    },

    updateAccount: ({ ownerId, patch, session }) => subscriptionModel.findOneAndUpdate(
      ownerScope(ownerId), { $set: patch },
      { returnDocument: 'after', runValidators: true, session }
    ).lean()
  };
}
