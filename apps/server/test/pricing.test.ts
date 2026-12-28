import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceQuote, pctOf, roundHalfUp } from '../src/domain/pricing';

test('roundHalfUp rounds .5 up and .4 down', () => {
  assert.equal(roundHalfUp(2.5), 3);
  assert.equal(roundHalfUp(2.4), 2);
  assert.equal(roundHalfUp(0.5), 1);
});

test('hand-checked breakdown: base 10000 x 2, addon 1500, markup 10%, discount 5%, tax 10%', () => {
  const b = priceQuote({
    base_price_minor: 10000,
    travellers: 2,
    addons: [{ name: 'Airport transfer', unit_price_minor: 1500, quantity: 1 }],
    markup_pct: 10,
    discount_pct: 5,
    tax_pct: 10,
    deposit_pct: 20,
    currency: 'USD',
  });
  assert.equal(b.base_total_minor, 20000);
  assert.equal(b.addons_total_minor, 1500);
  assert.equal(b.subtotal_minor, 21500);
  assert.equal(b.markup_amount_minor, 2150); // 21500 * 10%
  assert.equal(b.discount_amount_minor, 1183); // 23650 * 5% = 1182.5 -> 1183
  assert.equal(b.tax_amount_minor, 2247); // 22467 * 10% = 2246.7 -> 2247
  assert.equal(b.total_minor, 24714);
  assert.equal(b.deposit_minor, 4943); // 24714 * 20% = 4942.8 -> 4943
  assert.equal(b.balance_minor, 19771);
});

test('zero percentages leave the subtotal untouched', () => {
  const b = priceQuote({
    base_price_minor: 5000, travellers: 1, addons: [], markup_pct: 0, discount_pct: 0, tax_pct: 0, deposit_pct: 0, currency: 'USD',
  });
  assert.equal(b.total_minor, 5000);
  assert.equal(b.deposit_minor, 0);
  assert.equal(b.balance_minor, 5000);
});

test('pctOf handles .5 boundaries deterministically', () => {
  assert.equal(pctOf(100, 2.5), 3); // 2.5 -> 3
  assert.equal(pctOf(101, 50), 51); // 50.5 -> 51
});

test('rejects invalid inputs', () => {
  assert.throws(() => priceQuote({ base_price_minor: -1, travellers: 1, addons: [], markup_pct: 0, discount_pct: 0, tax_pct: 0, deposit_pct: 0, currency: 'USD' }));
  assert.throws(() => priceQuote({ base_price_minor: 100, travellers: 0, addons: [], markup_pct: 0, discount_pct: 0, tax_pct: 0, deposit_pct: 0, currency: 'USD' }));
  assert.throws(() => priceQuote({ base_price_minor: 100, travellers: 1, addons: [], markup_pct: 0, discount_pct: 101, tax_pct: 0, deposit_pct: 0, currency: 'USD' }));
});
