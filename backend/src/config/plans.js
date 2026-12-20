// Provisional commercial defaults for the MVP. All amounts are demo amounts;
// no real price, payment or agreement has been approved.
const plan = (code, demoPriceMinor, restaurants, categories, products) => Object.freeze({
  code,
  demoPriceMinor,
  demoCurrency: 'TRY',
  billingDays: code === 'free' ? null : 30,
  limits: Object.freeze({
    restaurants,
    categoriesPerRestaurant: categories,
    productsPerRestaurant: products
  })
});

export const PLANS = Object.freeze({
  free: plan('free', 0, 1, 5, 20),
  basic: plan('basic', 19900, 3, 20, 100),
  pro: plan('pro', 49900, 10, 100, 1000)
});

export const PLAN_CODES = Object.freeze(Object.keys(PLANS));
export const PAID_PLAN_CODES = Object.freeze(PLAN_CODES.filter(code => code !== 'free'));
export const DEMO_BILLING_MODE = 'mock';
