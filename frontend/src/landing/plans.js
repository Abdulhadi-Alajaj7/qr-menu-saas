// Preview limits mirror the backend's provisional catalog. Never present
// these as confirmed commercial prices when the API is unavailable.
const fallbackPlans = [
  { code: 'free', demoPriceMinor: null, demoCurrency: 'TRY', billingDays: null, limits: { restaurants: 1, categoriesPerRestaurant: 5, productsPerRestaurant: 20 } },
  { code: 'basic', demoPriceMinor: null, demoCurrency: 'TRY', billingDays: 30, limits: { restaurants: 3, categoriesPerRestaurant: 20, productsPerRestaurant: 100 } },
  { code: 'pro', demoPriceMinor: null, demoCurrency: 'TRY', billingDays: 30, limits: { restaurants: 10, categoriesPerRestaurant: 100, productsPerRestaurant: 1000 } },
];
export const SAMPLE_PLANS = Object.freeze(fallbackPlans);

export function parsePlans(payload) {
  if (!Array.isArray(payload?.plans) || payload.plans.length !== 3) throw new Error('Invalid catalog');
  const plans = ['free', 'basic', 'pro'].map((code) => {
    const plan = payload.plans.find((item) => item?.code === code);
    if (!plan || !Number.isSafeInteger(plan.demoPriceMinor) || plan.demoPriceMinor < 0 ||
      plan.demoCurrency !== 'TRY' || (code === 'free' ? plan.billingDays !== null : plan.billingDays !== 30) ||
      !['restaurants','categoriesPerRestaurant','productsPerRestaurant'].every((key) => Number.isSafeInteger(plan.limits?.[key]) && plan.limits[key] >= 0)) throw new Error('Invalid plan');
    return plan;
  });
  return plans;
}

export async function fetchPlans(signal) {
  const response = await fetch('/api/v1/subscriptions/plans', { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error('Plan request failed');
  return parsePlans(await response.json());
}

export function money(minor, locale) {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 }).format(minor / 100);
}
