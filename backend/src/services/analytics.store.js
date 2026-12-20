import { MenuViewDaily } from '../models/index.js';
import { SUPPORTED_LOCALES } from '../models/shared.js';

const ID = /^[a-fA-F0-9]{24}$/;
const WRITE_TIMEOUT_MS = 1500;

function scope(restaurantId) {
  if (typeof restaurantId !== 'string' || !ID.test(restaurantId)) {
    throw new Error('Verified restaurant scope required');
  }
  return { restaurantId };
}

export function createMongoAnalyticsStore(model = MenuViewDaily) {
  return {
    async increment({ restaurantId, day, locale }) {
      if (!SUPPORTED_LOCALES.includes(locale)) throw new Error('Unsupported locale');
      const filter = { ...scope(restaurantId), day, locale };
      const update = { $inc: { views: 1 } };
      try {
        // The unique compound index plus an atomic increment preserves counts
        // even when multiple visitors open a menu at the same time.
        await model.updateOne(filter, update, { upsert: true, timeoutMS: WRITE_TIMEOUT_MS, setDefaultsOnInsert: false });
      } catch (err) {
        // Competing first writes may race on the unique index. Only retry a
        // definite duplicate-key failure, never an ambiguous timeout.
        if (err?.code !== 11000) throw err;
        const result = await model.updateOne(filter, update, { timeoutMS: WRITE_TIMEOUT_MS });
        if (result.matchedCount !== 1) throw new Error('Daily counter unavailable');
      }
    },

    list({ restaurantId, from, until }) {
      return model.find({ ...scope(restaurantId), day: { $gte: from, $lt: until } })
        .select('day locale views -_id').sort({ day: 1, locale: 1 })
        .limit(90 * SUPPORTED_LOCALES.length).lean();
    }
  };
}
