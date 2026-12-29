// USD, 2026-12. See the dated sources and limitations in "How it works".
// Astra = AI Limits Board on Dec 11. Mix = Wokey medians for Dec 14–21.
export const plans = {
  plus:   { name: 'Plus', price: 20,  astra: 115,  mix: 82,   slug: 'chatgpt-plus' },
  pro100: { name: 'Pro 100', price: 100, astra: 1150, mix: 988,  slug: 'chatgpt-pro-100' },
  pro200: { name: 'Pro 200', price: 200, astra: 2300, mix: 1180, slug: 'chatgpt-pro-200' },
  pro500: { name: 'Pro 500', price: 500, astra: 5750, slug: 'chatgpt-pro-500' },
  custom: { name: 'Custom plan' },
};

// https://developers.openai.com/api/docs/pricing – Standard, short context, per 1M tokens.
export const models = {
  astra: { input: 8, cached: 0.40, output: 40 },
  sol:   { input: 2, cached: 0.10, output: 10 },
  terra: { input: 1, cached: 0.05, output: 5 },
  luna:  { input: 0.10, cached: 0.01, output: 0.50 },
};

export function fromTokens({ model, input, cached, output, share }) {
  for (const [field, value] of Object.entries({input, cached, output})) {
    if (!/^\d{0,12}$/.test(value)) return { field, error: 'Enter whole token counts up to 12 digits long.' };
  }
  if (+cached > +input) return { field: 'cached', error: 'Cached tokens can’t exceed total input.' };
  if (!(+input || +output)) return { error: 'Enter your token counts or try the example.' };
  const rates = models[model];
  const cost = ((input - cached) * rates.input + cached * rates.cached + output * rates.output) / 1e6;
  if (!/^\d{1,3}(?:\.\d{0,2})?$/.test(share) || +share <= 0 || +share > 100) {
    return { cost, field: 'share', error: 'Enter the sample’s weekly usage from 0.01% to 100%.' };
  }
  return { cost, rate: cost * 100 / share };
}

export function estimate({ rate, amount, bonus, price }) {
  const percentage = /^\d{1,3}(?:\.\d?)?$/;
  const money = /^\d{1,6}(?:\.\d{0,2})?$/;
  if (!percentage.test(amount) || +amount > 100) return { error: 'Enter 0–100% used with up to one decimal place.', field: 'amount' };
  if (!/^\d{1,3}$/.test(bonus)) return { error: 'Enter 0–999 extra resets.', field: 'bonus' };
  if (!money.test(price) || +price <= 0) return { error: 'Enter a monthly price from $0.01 to $999,999.99.', field: 'price' };
  if ((typeof rate === 'string' && !money.test(rate)) || !Number.isFinite(+rate) || +rate <= 0) {
    return { error: 'Enter a weekly cost from $0.01 to $999,999.99.', field: 'rate' };
  }

  const perPoint = rate / 100;
  const weekly = perPoint * amount;
  const total = weekly * (52 / 12 + Number(bonus));
  const delta = (Math.round(total * 100) - Math.round(price * 100)) / 100;
  return { perPoint, weekly, total, delta, ratio: total / price };
}
