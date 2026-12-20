import { SUPPORTED_LOCALES } from '../models/shared.js';
import { createMongoAnalyticsStore } from './analytics.store.js';

const DAY_MS = 86400000;
const dayStart = time => new Date(Math.floor(Number(time) / DAY_MS) * DAY_MS);
const dayKey = date => new Date(date).toISOString().slice(0, 10);

export function createAnalyticsService({
  store = createMongoAnalyticsStore(), clock = Date.now,
  warn = () => console.warn('Menu analytics write failed')
} = {}) {
  let lastWarning = -Infinity;
  return {
    // Analytics is best effort: failure cannot prevent access to the menu.
    async recordView({ restaurantId, locale }) {
      try {
        await store.increment({ restaurantId, locale, day: dayStart(clock()) });
      } catch {
        const now = Date.now();
        if (now - lastWarning >= 60000) {
          lastWarning = now;
          warn();
        }
      }
    },

    async getOverview(restaurantId, { days = 30 } = {}) {
      if (!Number.isInteger(days) || days < 1 || days > 90) throw new Error('Invalid analytics range');
      const today = dayStart(clock());
      const from = new Date(today.getTime() - (days - 1) * DAY_MS);
      const until = new Date(today.getTime() + DAY_MS);
      const daily = Array.from({ length: days }, (_, i) => ({
        date: dayKey(from.getTime() + i * DAY_MS), views: 0
      }));
      const dayMap = new Map(daily.map(item => [item.date, item]));
      const byLocale = SUPPORTED_LOCALES.map(locale => ({ locale, views: 0 }));
      const localeMap = new Map(byLocale.map(item => [item.locale, item]));
      let totalViews = 0;

      const rows = await store.list({ restaurantId, from, until });
      for (const row of rows) {
        const day = dayMap.get(dayKey(row.day));
        const locale = localeMap.get(row.locale);
        if (!day || !locale || !Number.isSafeInteger(row.views) || row.views < 0) {
          throw new Error('Invalid analytics counter');
        }
        day.views += row.views;
        locale.views += row.views;
        totalViews += row.views;
      }
      return {
        range: { from: dayKey(from), to: dayKey(today), days, timezone: 'UTC' },
        totalViews, todayViews: daily.at(-1).views, daily, byLocale
      };
    }
  };
}
