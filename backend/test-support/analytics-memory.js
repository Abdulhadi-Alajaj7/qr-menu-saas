export function memoryAnalyticsStore() {
  const records = new Map();
  return {
    records,
    async increment({ restaurantId, day, locale }) {
      const key = [restaurantId, day.toISOString(), locale].join(':');
      const previous = records.get(key);
      records.set(key, { restaurantId, day, locale, views: (previous?.views ?? 0) + 1 });
    },
    async list({ restaurantId, from, until }) {
      return [...records.values()].filter(row => row.restaurantId === restaurantId && row.day >= from && row.day < until);
    }
  };
}
