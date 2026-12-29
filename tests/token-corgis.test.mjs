import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromTokens, weeklyFromPrice, estimate, plans } from '../tools/token-goblin/pricing.mjs';

const sample = { model: 'astra', input: '6000000', cached: '2500000', output: '775000', share: '10' };
const receipt = { amount: '50', price: '200', bonus: '0', rate: plans.pro200.astra };

test('Custom Auto matches Astra tiers, interpolates in cents and scales outside the known prices', () => {
  for (const tier of Object.values(plans).filter(t => t.price)) {
    assert.equal(weeklyFromPrice(String(tier.price)), tier.astra);
  }
  for (const [price, rate] of [['10', 57.5], ['50', 503.13], ['60', 632.5], ['150', 1725],
    ['150.01', 1725.12], ['300', 3450], ['600', 6900], ['999999.99', 11499999.89]]) {
    assert.equal(weeklyFromPrice(price), rate);
    assert.equal(estimate({ ...receipt, price, rate }).weekly, rate / 2);
    assert.equal(estimate({ ...receipt, price, rate: String(rate) }).weekly, rate / 2);
  }
  for (const price of ['', '0', '-10', '.', '12.345', '1000000']) assert.equal(weeklyFromPrice(price), null);
});

test('Standard, short-context prices count cached input once and apply the model rate', () => {
  for (const [model, cost] of Object.entries({ astra: 60, sol: 15, terra: 7.5, luna: .7625 })) {
    const result = fromTokens({ ...sample, model });
    assert.equal(result.cost, cost);
    assert.ok(Math.abs(result.rate - cost * 10) < 1e-10);
  }
  assert.equal(fromTokens({ ...sample, input: '1000000', cached: '1000000', output: '' }).cost, .4);
  assert.equal(fromTokens({ ...sample, input: '1000000', cached: '', output: '' }).cost, 8);
});

test('A percentage of the weekly meter sets the rate, separate from typical usage', () => {
  const { rate } = fromTokens(sample);
  const result = estimate({ ...receipt, rate });
  assert.equal(result.perPoint, 6);
  assert.equal(result.weekly, 300);
  assert.equal(result.total, 1300);
  assert.equal(result.ratio, 6.5);
  assert.equal(result.delta, 1100);
  assert.equal(estimate({ ...receipt, rate, bonus: '2' }).total, 1900);
});

test('Keep tier prices, Astra projections and mixed workload data separate', () => {
  assert.deepEqual(Object.values(plans).filter(p => p.price).map(p => [p.price, p.astra, p.mix]),
    [[20, 115, 82], [100, 1150, 988], [200, 2300, 1180], [500, 5750, undefined]]);
  assert.equal(estimate(receipt).weekly, 1150);
  assert.equal(estimate({ ...receipt, rate: plans.pro200.mix }).weekly, 590);
  assert.equal(estimate({ ...receipt, amount: '100', rate: '2400' }).total, 10400);
  assert.equal(estimate({ ...receipt, amount: '0', bonus: '2' }).delta, -200);
});

test('Incomplete samples, impossible totals and invalid receipt fields do not generate bills', () => {
  for (const invalid of [{ cached: '6000001' }, { input: '-1' }, { share: '0' }, { share: '101' },
    { share: '' }, { output: '1.5' }, { input: '', output: '', cached: '' }]) {
    assert.ok(fromTokens({ ...sample, ...invalid }).error);
  }
  for (const invalid of [{ rate: undefined }, { rate: '' }, { rate: '-1' }, { rate: '0' }, { price: '0' },
    { amount: '100.1' }, { bonus: '1.5' }, { amount: '' }]) {
    assert.ok(estimate({ ...receipt, ...invalid }).error);
  }
});
