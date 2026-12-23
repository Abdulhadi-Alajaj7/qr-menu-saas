import { ApiError } from '../utils/api-error.js';

export const DAY = 86400000;
export const TERMS = Object.freeze({ monthly: 1, semiannual: 6, annual: 12 });
export const LOCALES = ['ar', 'tr', 'en'];
export const invalid = message => new ApiError(400, 'VALIDATION_ERROR', message);
export function phoneNumber(value) {
  if (typeof value !== 'string') throw invalid('Use an international phone number');
  const number = value.trim().replace(/[\s()-]/g, '').replace(/^\+/, '');
  if (!/^[1-9]\d{7,14}$/.test(number)) throw invalid('Use an international phone number');
  return number;
}
export function text(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw invalid('Invalid text');
  return value.trim();
}
export function termEnd(start, term) {
  if (!Object.hasOwn(TERMS, term)) throw invalid('Invalid subscription term');
  // Calendar months, clamped at month end; UTC avoids daylight-saving jumps.
  const end = new Date(start);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + TERMS[term]);
  const last = new Date(end);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  end.setUTCDate(Math.min(day, last.getUTCDate()));
  return end;
}
export function membershipStatus(profile, now = Date.now()) {
  if (!profile || !profile.periodEnd) return 'expired';
  return Number(new Date(profile.periodEnd)) > Number(now) ? profile.term === 'trial' ? 'trial' : 'active' : 'expired';
}
export function defaultSettings(phone = '') {
  return { contactPhone: phone, supportEmail:'',revision:0, plans: Object.keys(TERMS).map(term => ({ term, priceMinor: null, currency: 'USD', offer: null })) };
}
function dateValue(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value) || !Number.isFinite(Date.parse(value))) throw invalid('Invalid date');
  return new Date(value);
}
function price(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 100000000000) throw invalid('Invalid price');
  return value;
}
export function settingsInput(body) {
  if (!body || !Array.isArray(body.plans) || body.plans.length !== 3) throw invalid('Three subscription terms are required');
  const plans = body.plans.map(item => {
    if (!item || !Object.hasOwn(TERMS, item.term) || !['USD','TRY','SYP','EUR','SAR','JOD','EGP'].includes(item.currency)) throw invalid('Invalid plan');
    const priceMinor = item.priceMinor === null ? null : price(item.priceMinor);
    let offer = null;
    if (item.offer != null) {
      const start = dateValue(item.offer.start), end = dateValue(item.offer.end), amount = price(item.offer.priceMinor);
      if (start >= end || priceMinor === null || amount >= priceMinor) throw invalid('Offer must have a lower price and valid dates');
      offer = { priceMinor: amount, start, end };
    }
    return {term:item.term, currency:item.currency, priceMinor, offer};
  });
  if (new Set(plans.map(p=>p.term)).size !== 3) throw invalid('Duplicate subscription term');
  const supportEmail=body.supportEmail??'';
  if(typeof supportEmail!=='string'||supportEmail.length>254||(supportEmail.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail.trim()))) throw invalid('Invalid support email');
  return { contactPhone: phoneNumber(body.contactPhone), supportEmail:supportEmail.trim().toLowerCase(), plans };
}
export function publicSettings(settings, now = Date.now()) {
  return { contactPhone:settings.contactPhone, supportEmail:settings.supportEmail??'', plans:settings.plans.map(p => ({
    term:p.term, currency:p.currency, priceMinor:p.priceMinor,
    offer:p.offer && +new Date(p.offer.start)<=now && now<+new Date(p.offer.end) ? {priceMinor:p.offer.priceMinor,end:p.offer.end} : null
  })) };
}
export function reminderKind(profile, now = Date.now()) {
  const remaining = +new Date(profile?.periodEnd) - now;
  if (!profile?.reminderConsent || !Number.isFinite(remaining)) return null;
  if (remaining <= 0) return !profile.notices?.expired ? 'expired' : null;
  if (remaining <= 2 * DAY) return !profile.notices?.expiring ? 'expiring' : null;
  return null;
}
