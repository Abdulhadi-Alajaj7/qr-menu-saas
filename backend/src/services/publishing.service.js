import QRCode from 'qrcode';
import { ApiError } from '../utils/api-error.js';
import { SUPPORTED_LOCALES } from '../models/shared.js';
import { resolvedMenuSettings } from '../models/menu-settings.js';
import {
  createMongoPublishingStore, MAX_PUBLIC_CATEGORIES, MAX_PUBLIC_PRODUCTS
} from './publishing.store.js';

const missing = () => new ApiError(404, 'RESTAURANT_NOT_FOUND', 'Restaurant not found');
const menuMissing = () => new ApiError(404, 'MENU_NOT_FOUND', 'Menu not available');
const inactive = () => new ApiError(409, 'RESTAURANT_INACTIVE', 'Activate the restaurant before publishing');
const suspended = () => new ApiError(409, 'RESTAURANT_PLATFORM_SUSPENDED', 'Restaurant is restricted by the platform');
const notReady = () => new ApiError(409, 'MENU_NOT_READY', 'An active category with at least one available product is required');

function verifyCapacity({ categories, products }) {
  if (categories.length > MAX_PUBLIC_CATEGORIES || products.length > MAX_PUBLIC_PRODUCTS) {
    throw new ApiError(409, 'MENU_CAPACITY_EXCEEDED', 'Public menu exceeds supported size');
  }
}

function translation(value, selected, fallback) {
  for (const locale of new Set([selected, fallback, ...SUPPORTED_LOCALES])) {
    if (typeof value?.[locale] === 'string' && value[locale].trim()) return value[locale];
  }
  return null;
}

function localizedMenu(restaurant, menu, requestedLocale) {
  const settings = resolvedMenuSettings(restaurant.menuSettings);
  const enabledLocales = restaurant.enabledLocales?.length ? restaurant.enabledLocales : ['ar'];
  const defaultLocale = enabledLocales.includes(restaurant.defaultLocale)
    ? restaurant.defaultLocale
    : enabledLocales[0];
  const locale = enabledLocales.includes(requestedLocale) ? requestedLocale : defaultLocale;
  const groups = new Map(menu.categories.map(category => [String(category._id), {
    id: String(category._id),
    name: translation(category.name, locale, defaultLocale),
    sortOrder: category.sortOrder,
    products: []
  }]));

  for (const product of menu.products) {
    const group = groups.get(String(product.categoryId));
    if (!group) continue;
    group.products.push({
      id: String(product._id),
      name: translation(product.name, locale, defaultLocale),
      description: settings.showDescriptions ? translation(product.description, locale, defaultLocale) : null,
      priceMinor: settings.showPrices ? product.priceMinor : null,
      imageUrl: settings.showProductImages ? product.imageUrl ?? null : null,
      isAvailable: product.isAvailable,
      sortOrder: product.sortOrder
    });
  }

  return {
    restaurant: {
      name: restaurant.name,
      slug: restaurant.slug,
      currency: restaurant.currency,
      description: restaurant.description ?? null,
      phone: restaurant.phone ?? null,
      address: restaurant.address ?? null,
      defaultLocale,
      enabledLocales
    },
    locale,
    settings,
    categories: [...groups.values()].filter(group => group.products.length > 0)
  };
}

export function createPublishingService({
  publicMenuBaseUrl = 'http://localhost:5173',
  store = createMongoPublishingStore(),
  clock = Date.now
} = {}) {
  function publicUrl(slug) {
    return new URL('/m/' + encodeURIComponent(slug), publicMenuBaseUrl).href;
  }

  function publishingDto(restaurant) {
    return {
      isPublished: Boolean(restaurant.publishedAt),
      publiclyAvailable: Boolean(restaurant.publishedAt && restaurant.status === 'active' && !restaurant.archivedAt && !restaurant.platformSuspendedAt),
      publishedAt: restaurant.publishedAt ?? null,
      platformSuspendedAt: restaurant.platformSuspendedAt ?? null,
      publicUrl: publicUrl(restaurant.slug),
      settings: resolvedMenuSettings(restaurant.menuSettings)
    };
  }

  async function readOwned(ownerId, restaurantId) {
    const restaurant = await store.findOwned({ ownerId, restaurantId });
    if (!restaurant) throw missing();
    return restaurant;
  }

  return {
    async getSettings(ownerId, restaurantId) {
      return publishingDto(await readOwned(ownerId, restaurantId));
    },

    async updateSettings(ownerId, restaurantId, settings) {
      // Defense in depth: never permit an arbitrary dotted update path.
      const allowed = Object.keys(resolvedMenuSettings());
      const filtered = Object.fromEntries(Object.entries(settings).filter(([key]) => allowed.includes(key)));
      const restaurant = await store.updateSettings({ ownerId, restaurantId, settings: filtered });
      if (!restaurant) throw missing();
      return publishingDto(restaurant);
    },

    async publish(ownerId, restaurantId) {
      const restaurant = await readOwned(ownerId, restaurantId);
      if (restaurant.platformSuspendedAt) throw suspended();
      if (restaurant.status !== 'active') throw inactive();
      if (restaurant.publishedAt) return publishingDto(restaurant);
      const settings = resolvedMenuSettings(restaurant.menuSettings);
      const menu = await store.loadVisibleMenu({ restaurantId, showUnavailableProducts: settings.showUnavailableProducts });
      verifyCapacity(menu);
      if (!menu.products.some(product => product.isAvailable)) throw notReady();
      const updated = await store.publish({ ownerId, restaurantId, now: new Date(clock()) });
      if (updated) return publishingDto(updated);
      const current = await readOwned(ownerId, restaurantId);
      if (current.platformSuspendedAt) throw suspended();
      if (current.status !== 'active') throw inactive();
      if (current.publishedAt) return publishingDto(current);
      throw new ApiError(409, 'MENU_CHANGED', 'Menu changed; retry publication');
    },

    async unpublish(ownerId, restaurantId) {
      const restaurant = await store.unpublish({ ownerId, restaurantId });
      if (!restaurant) throw missing();
      return publishingDto(restaurant);
    },

    async qrCode(ownerId, restaurantId) {
      const restaurant = await readOwned(ownerId, restaurantId);
      const url = publicUrl(restaurant.slug);
      const png = await QRCode.toBuffer(url, {
        type: 'png', width: 512, margin: 4, errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#ffffff' }
      });
      return { png, filename: restaurant.slug + '-qr.png' };
    },

    async getPublicMenu(slug, { lang } = {}, { onView } = {}) {
      if (typeof slug !== 'string' || slug.length < 3 || slug.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug)) {
        throw menuMissing();
      }
      const restaurant = await store.findPublished(slug.toLowerCase());
      if (!restaurant) throw menuMissing();
      const settings = resolvedMenuSettings(restaurant.menuSettings);
      const menu = await store.loadVisibleMenu({
        restaurantId: String(restaurant._id),
        showUnavailableProducts: settings.showUnavailableProducts
      });
      verifyCapacity(menu);
      // Re-check availability after assembling the data, so a concurrent
      // publish-status change cannot leave a long-lived cached public menu.
      const current = await store.findPublished(slug.toLowerCase());
      if (!current || String(current._id) !== String(restaurant._id)) throw menuMissing();
      // Reload if the owner changed visibility settings during the read.
      const currentSettings = resolvedMenuSettings(current.menuSettings);
      let visibleMenu = menu;
      if (currentSettings.showUnavailableProducts !== settings.showUnavailableProducts) {
        const refreshed = await store.loadVisibleMenu({
          restaurantId: String(current._id),
          showUnavailableProducts: currentSettings.showUnavailableProducts
        });
        verifyCapacity(refreshed);
        visibleMenu = refreshed;
      }
      const result = localizedMenu(current, visibleMenu, lang);
      // Only the verified restaurant and effective served language are sent
      // to analytics, not any request metadata or caller-supplied identifiers.
      if (onView) await onView({ restaurantId: String(current._id), locale: result.locale });
      return result;
    }
  };
}
