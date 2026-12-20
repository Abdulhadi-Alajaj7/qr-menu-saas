import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { User, Restaurant, Category, Product } from '../src/models/index.js';

const id = () => new mongoose.Types.ObjectId();

test('user normalizes email, defaults to owner, and hides password hash', async () => {
  const user = new User({ name: ' Owner ', email: ' OWNER@example.com ', passwordHash: 'example-hash' });
  await user.validate();
  assert.equal(user.email, 'owner@example.com');
  assert.equal(user.role, 'owner');
  assert.ok(!('passwordHash' in user.toJSON()));
  assert.equal(User.schema.path('passwordHash').options.select, false);
  assert.ok(User.schema.indexes().some(([keys, opts]) => keys.email === 1 && opts.unique));
  await assert.rejects(new User({ name: 'Owner', email: 'bad-address', passwordHash: 'hash' }).validate(), error => Boolean(error.errors?.email));
});

test('restaurant has owner, unique slug, currency and valid locales', async () => {
  const fields = { ownerId: id(), name: 'Cafe', slug: 'cafe-one', currency: 'try', enabledLocales: ['tr', 'ar'], defaultLocale: 'tr' };
  const restaurant = new Restaurant(fields);
  await restaurant.validate();
  assert.equal(restaurant.currency, 'TRY');
  assert.ok(Restaurant.schema.indexes().some(([keys, opts]) => keys.slug === 1 && opts.unique));
  await assert.rejects(new Restaurant({ ...fields, ownerId: undefined }).validate(), error => Boolean(error.errors?.ownerId));
  await assert.rejects(new Restaurant({ ...fields, defaultLocale: 'en' }).validate(), error => Boolean(error.errors?.defaultLocale));
  await assert.rejects(new Restaurant({ ...fields, enabledLocales: ['tr', 'tr'] }).validate(), error => Boolean(error.errors?.enabledLocales));
  await assert.rejects(new Restaurant({ ...fields, slug: 'invalid slug' }).validate(), error => Boolean(error.errors?.slug));
});

test('category requires tenant and at least one translated name', async () => {
  const restaurantId = id();
  await new Category({ restaurantId, name: { ar: 'مشروبات', tr: 'İçecekler' } }).validate();
  await assert.rejects(new Category({ name: { ar: 'مشروبات' } }).validate(), error => Boolean(error.errors?.restaurantId));
  await assert.rejects(new Category({ restaurantId, name: {} }).validate(), error => Boolean(error.errors?.name));
  assert.equal(Category.schema.path('restaurantId').options.immutable, true);
  assert.ok(Category.schema.indexes().some(([keys]) => keys.restaurantId === 1 && keys.sortOrder === 1));
});

test('product requires tenant, category, localized name and integer minor-unit price', async () => {
  const fields = { restaurantId: id(), categoryId: id(), name: { en: 'Tea' }, priceMinor: 2500 };
  const product = new Product(fields);
  await product.validate();
  assert.equal(product.priceMinor, 2500);
  await assert.rejects(new Product({ ...fields, priceMinor: -1 }).validate(), error => Boolean(error.errors?.priceMinor));
  await assert.rejects(new Product({ ...fields, priceMinor: 20.5 }).validate(), error => Boolean(error.errors?.priceMinor));
  await assert.rejects(new Product({ ...fields, categoryId: undefined }).validate(), error => Boolean(error.errors?.categoryId));
  await assert.rejects(new Product({ ...fields, restaurantId: undefined }).validate(), error => Boolean(error.errors?.restaurantId));
  assert.ok(Product.schema.indexes().some(([keys]) => keys.restaurantId === 1 && keys.categoryId === 1));
});
