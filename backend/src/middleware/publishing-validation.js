import { ApiError } from '../utils/api-error.js';
import { SUPPORTED_LOCALES } from '../models/shared.js';
import { DEFAULT_MENU_SETTINGS, HEX_COLOR, MENU_TEMPLATES, MENU_FONT_STYLES } from '../models/menu-settings.js';
import { isHttpsImageUrl } from '../utils/image-url.js';

const invalid = message => new ApiError(400, 'VALIDATION_ERROR', message);

function fields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !allowed.includes(key))) {
    throw invalid('Unexpected or invalid request fields');
  }
}

export function menuSettingsInput(body) {
  fields(body, Object.keys(DEFAULT_MENU_SETTINGS));
  if (!Object.keys(body).length) throw invalid('Provide at least one menu setting');
  const result = {};
  for (const [key, value] of Object.entries(body)) {
    if (key === 'template') {
      if (!MENU_TEMPLATES.includes(value)) throw invalid('Unsupported menu template');
      result[key] = value;
    } else if (key === 'fontStyle') {
      if (!MENU_FONT_STYLES.includes(value)) throw invalid('Unsupported font style');
      result[key] = value;
    } else if (['primaryColor', 'accentColor', 'backgroundColor', 'textColor'].includes(key)) {
      if (typeof value !== 'string' || !HEX_COLOR.test(value)) throw invalid('Colors must use #RRGGBB format');
      result[key] = value.toLowerCase();
    } else if (key === 'logoUrl' || key === 'coverImageUrl') {
      if (value === null || (typeof value === 'string' && !value.trim())) {
        result[key] = null;
      } else {
        if (typeof value !== 'string' || !isHttpsImageUrl(value.trim())) throw invalid('Image URL must use HTTPS or be null');
        result[key] = value.trim();
      }
    } else {
      if (typeof value !== 'boolean') throw invalid(`${key} must be a boolean`);
      result[key] = value;
    }
  }
  return result;
}

export function publicMenuInput(query) {
  fields(query, ['lang']);
  if (query.lang !== undefined && !SUPPORTED_LOCALES.includes(query.lang)) {
    throw invalid('Unsupported language');
  }
  return { lang: query.lang };
}

export function emptyPublicationInput(body) {
  fields(body, []);
}
