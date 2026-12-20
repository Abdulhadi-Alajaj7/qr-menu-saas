import { ApiError } from '../utils/api-error.js';
import { SUPPORTED_LOCALES } from '../models/shared.js';
import { isHttpsImageUrl } from '../utils/image-url.js';

const invalid = message => new ApiError(400, 'VALIDATION_ERROR', message);
const own = (object, key) => Object.hasOwn(object, key);
const ID = /^[a-fA-F0-9]{24}$/;
const CATEGORY_FIELDS = ['name', 'sortOrder', 'isActive'];
const PRODUCT_FIELDS = ['categoryId', 'name', 'description', 'priceMinor', 'imageUrl', 'sortOrder', 'isAvailable'];

function fields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !allowed.includes(key))) {
    throw invalid('Unexpected or invalid request fields');
  }
}

function translations(value, label, max, { partial = false, nullable = false } = {}) {
  if (nullable && value === null) return null;
  fields(value, SUPPORTED_LOCALES);
  if (partial && Object.keys(value).length === 0) throw invalid(`Provide at least one ${label} translation`);
  const result = {};
  for (const [language, text] of Object.entries(value)) {
    if (text === null || (typeof text === 'string' && !text.trim())) {
      if (partial) result[language] = null;
      continue;
    }
    if (typeof text !== 'string' || text.trim().length > max) {
      throw invalid(`${label} translations must contain at most ${max} characters or null`);
    }
    result[language] = text.trim();
  }
  if (!partial && label === 'Name' && Object.keys(result).length === 0) {
    throw invalid('At least one name translation is required');
  }
  return result;
}

function integer(value, field, max) {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) {
    throw invalid(`${field} must be an integer between 0 and ${max}`);
  }
  return value;
}

function boolean(value, field) {
  if (typeof value !== 'boolean') throw invalid(`${field} must be a boolean`);
  return value;
}

function categoryId(value) {
  if (typeof value !== 'string' || !ID.test(value)) throw invalid('Invalid category identifier');
  return value.toLowerCase();
}

function imageUrl(value) {
  if (value === null) return null;
  if (typeof value !== 'string') throw invalid('Image URL must be an HTTPS URL or null');
  if (!value.trim()) return null;
  if (!isHttpsImageUrl(value.trim())) throw invalid('Image URL must be an HTTPS URL or null');
  return value.trim();
}

function categoryInput(body, partial) {
  fields(body, CATEGORY_FIELDS);
  if (partial && Object.keys(body).length === 0) throw invalid('Provide at least one editable field');
  const result = {};
  if (!partial || own(body, 'name')) result.name = translations(body.name, 'Name', 120, { partial });
  if (own(body, 'sortOrder')) result.sortOrder = integer(body.sortOrder, 'sortOrder', 100000);
  if (own(body, 'isActive')) result.isActive = boolean(body.isActive, 'isActive');
  return result;
}

function productInput(body, partial) {
  fields(body, PRODUCT_FIELDS);
  if (partial && Object.keys(body).length === 0) throw invalid('Provide at least one editable field');
  const result = {};
  if (!partial || own(body, 'categoryId')) result.categoryId = categoryId(body.categoryId);
  if (!partial || own(body, 'name')) result.name = translations(body.name, 'Name', 120, { partial });
  if (!partial || own(body, 'priceMinor')) result.priceMinor = integer(body.priceMinor, 'priceMinor', 100000000000);
  if (own(body, 'description')) {
    result.description = translations(body.description, 'Description', 2000, { partial, nullable: true });
  }
  if (own(body, 'imageUrl')) result.imageUrl = imageUrl(body.imageUrl);
  if (own(body, 'sortOrder')) result.sortOrder = integer(body.sortOrder, 'sortOrder', 100000);
  if (own(body, 'isAvailable')) result.isAvailable = boolean(body.isAvailable, 'isAvailable');
  return result;
}

export const createCategoryInput = body => categoryInput(body, false);
export const updateCategoryInput = body => categoryInput(body, true);
export const createProductInput = body => productInput(body, false);
export const updateProductInput = body => productInput(body, true);

function queryInteger(value, fallback, max, field) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) throw invalid(`${field} must be a positive integer`);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number > max) throw invalid(`${field} must be at most ${max}`);
  return number;
}

function queryBoolean(value, field) {
  if (value === undefined) return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw invalid(`${field} must be true or false`);
}

function pagination(query) {
  return {
    page: queryInteger(query.page, 1, 1000, 'page'),
    limit: queryInteger(query.limit, 50, 100, 'limit')
  };
}

export function listCategoryInput(query) {
  fields(query, ['page', 'limit', 'isActive']);
  return { ...pagination(query), isActive: queryBoolean(query.isActive, 'isActive') };
}

export function listProductInput(query) {
  fields(query, ['page', 'limit', 'categoryId', 'isAvailable']);
  return {
    ...pagination(query),
    categoryId: query.categoryId === undefined ? undefined : categoryId(query.categoryId),
    isAvailable: queryBoolean(query.isAvailable, 'isAvailable')
  };
}
