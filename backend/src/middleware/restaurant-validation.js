import { ApiError } from '../utils/api-error.js';
import { SUPPORTED_LOCALES, STATUS } from '../models/shared.js';
import { SUPPORTED_CURRENCIES } from '../models/restaurant.model.js';

const invalid = message => new ApiError(400, 'VALIDATION_ERROR', message);
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const PROFILE_FIELDS = ['name', 'description', 'phone', 'address', 'defaultLocale', 'enabledLocales'];

function fields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !allowed.includes(key))) {
    throw invalid('Unexpected or invalid request fields');
  }
}

function requiredText(value, field, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw invalid(`${field} must contain 1-${max} characters`);
  }
  return value.trim();
}

function optionalText(value, field, max) {
  if (value === null) return null;
  if (typeof value !== 'string' || value.trim().length > max) {
    throw invalid(`${field} must be text of at most ${max} characters or null`);
  }
  return value.trim() || null;
}

function slug(value) {
  const result = requiredText(value, 'slug', 80).toLowerCase();
  if (result.length < 3 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(result)) {
    throw invalid('Slug must contain 3-80 lowercase letters, numbers or separated hyphens');
  }
  return result;
}

function currency(value) {
  const result = requiredText(value, 'currency', 3).toUpperCase();
  if (!SUPPORTED_CURRENCIES.has(result)) throw invalid('Unsupported currency code');
  return result;
}

function locale(value) {
  if (!SUPPORTED_LOCALES.includes(value)) throw invalid('Unsupported locale');
  return value;
}

function locales(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > SUPPORTED_LOCALES.length ||
      value.some(item => !SUPPORTED_LOCALES.includes(item)) ||
      new Set(value).size !== value.length) {
    throw invalid('Enabled locales must be a nonempty list of distinct supported locales');
  }
  return [...value];
}

export function validateLocalePair(defaultLocale, enabledLocales) {
  if (!enabledLocales.includes(defaultLocale)) {
    throw invalid('Default locale must be included in enabled locales');
  }
}

function profile(body) {
  const result = {};
  if (has(body, 'name')) result.name = requiredText(body.name, 'name', 120);
  if (has(body, 'description')) result.description = optionalText(body.description, 'description', 1000);
  if (has(body, 'phone')) result.phone = optionalText(body.phone, 'phone', 40);
  if (has(body, 'address')) result.address = optionalText(body.address, 'address', 300);
  if (has(body, 'defaultLocale')) result.defaultLocale = locale(body.defaultLocale);
  if (has(body, 'enabledLocales')) result.enabledLocales = locales(body.enabledLocales);
  return result;
}

export function createRestaurantInput(body) {
  fields(body, [...PROFILE_FIELDS, 'slug', 'currency']);
  const result = profile(body);
  result.name = requiredText(body.name, 'name', 120);
  result.slug = slug(body.slug);
  result.currency = currency(body.currency);
  result.enabledLocales ??= [result.defaultLocale ?? 'ar'];
  result.defaultLocale ??= result.enabledLocales[0];
  validateLocalePair(result.defaultLocale, result.enabledLocales);
  return result;
}

export function updateRestaurantInput(body) {
  // Slug and currency stay stable to protect printed menu links and stored prices.
  fields(body, [...PROFILE_FIELDS, 'status']);
  if (Object.keys(body).length === 0) throw invalid('Provide at least one editable field');
  const result = profile(body);
  if (has(body, 'status')) {
    if (!STATUS.includes(body.status)) throw invalid('Unsupported restaurant status');
    result.status = body.status;
  }
  return result;
}

function integer(value, fallback, max, field) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    throw invalid(`${field} must be a positive integer`);
  }
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number > max) throw invalid(`${field} must be at most ${max}`);
  return number;
}

export function listRestaurantInput(query) {
  fields(query, ['page', 'limit', 'status']);
  const page = integer(query.page, 1, 1000, 'page');
  const limit = integer(query.limit, 20, 50, 'limit');
  const status = query.status;
  if (status !== undefined && !STATUS.includes(status)) throw invalid('Unsupported restaurant status');
  return { page, limit, status };
}
