import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMongoAnalyticsStore } from '../src/services/analytics.store.js';
import { MenuViewDaily, models } from '../src/models/index.js';
import { VIEW_RETENTION_DAYS } from '../src/models/menu-view-daily.model.js';

const restaurantId = 'a'.repeat(24);
const day = new Date('2026-01-05T00:00:00Z');
const view = { restaurantId, day, locale: 'ar' };

test('Mongo analytics repository atomically increments tenant/day/locale and retries only definite duplicate key errors', async () => {
  const writes = [];
  const store = createMongoAnalyticsStore({
    async updateOne(filter, update, options) {
      writes.push({ filter, update, options });
      if (writes.length === 1) throw Object.assign(new Error('duplicate'), { code: 11000 });
      return { matchedCount: 1 };
    }
  });
  await store.increment(view);
  assert.equal(writes.length, 2);
  for (const write of writes) {
    assert.deepEqual(write.filter, view);
    assert.deepEqual(write.update, { $inc: { views: 1 } });
    assert.equal(write.options.timeoutMS, 1500);
  }
  assert.equal(writes[0].options.upsert, true);
  assert.equal(writes[1].options.upsert, undefined);
  await assert.rejects(store.increment({ ...view, restaurantId: 'invalid' }));
  await assert.rejects(store.increment({ ...view, locale: 'ar.views' }));
  assert.equal(writes.length, 2);
  let attempts = 0;
  const timeout = createMongoAnalyticsStore({ async updateOne() {
    attempts++;
    throw new Error('timeout');
  } });
  await assert.rejects(timeout.increment(view), /timeout/);
  assert.equal(attempts, 1);
});

test('Mongo analytics range query selects only aggregate fields and scopes restaurant and dates', async () => {
  const calls = [];
  const until = new Date('2026-01-07T00:00:00Z');
  const chain = {
    select(value) { calls.push(['select', value]); return this; },
    sort(value) { calls.push(['sort', value]); return this; },
    limit(value) { calls.push(['limit', value]); return this; },
    lean() { return Promise.resolve([]); }
  };
  const store = createMongoAnalyticsStore({ find(filter) { calls.push(['find', filter]); return chain; } });
  await store.list({ restaurantId, from: day, until });
  assert.deepEqual(calls, [
    ['find', { restaurantId, day: { $gte: day, $lt: until } }],
    ['select', 'day locale views -_id'], ['sort', { day: 1, locale: 1 }], ['limit', 270]
  ]);
  assert.throws(() => store.list({ restaurantId: 'invalid', from: day, until }));
});

test('daily aggregate schema enforces UTC midnight, supported languages, safe counters and retention indexes', async () => {
  assert.ok(models.includes(MenuViewDaily));
  const indexes = MenuViewDaily.schema.indexes();
  assert.ok(indexes.some(([keys, options]) => keys.restaurantId === 1 && keys.day === 1 && keys.locale === 1 && options.unique));
  assert.ok(indexes.some(([keys, options]) => keys.day === 1 && Object.keys(keys).length === 1 && options.expireAfterSeconds === VIEW_RETENTION_DAYS * 86400));
  await new MenuViewDaily({ ...view, views: 2 }).validate();
  for (const patch of [{ day: new Date(day.getTime() + 1000) }, { locale: 'fr' }, { views: -1 }, { views: 1.5 }]) {
    await assert.rejects(new MenuViewDaily({ ...view, views: 2, ...patch }).validate());
  }
  assert.throws(() => new MenuViewDaily({ ...view, views: 2, ip: 'ignored' }), /strict mode/);
});

test('actual Mongoose model casts scope for an atomic upsert and forwards timeout to the driver', async () => {
  const original = MenuViewDaily.collection.updateOne;
  const calls = [];
  MenuViewDaily.collection.updateOne = async (...args) => {
    calls.push(args);
    return { matchedCount: 1, acknowledged: true };
  };
  try {
    await createMongoAnalyticsStore().increment(view);
    assert.equal(calls.length, 1);
    const [[filter, update, options]] = calls;
    assert.equal(filter.restaurantId.toHexString(), restaurantId);
    assert.equal(filter.day.getTime(), day.getTime());
    assert.equal(filter.locale, 'ar');
    assert.deepEqual(update, { $inc: { views: 1 } });
    assert.equal(options.upsert, true);
    assert.equal(options.timeoutMS, 1500);
  } finally {
    MenuViewDaily.collection.updateOne = original;
  }
});
