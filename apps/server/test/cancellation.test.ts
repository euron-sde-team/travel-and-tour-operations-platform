import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cancellationOutcome, daysBeforeDeparture, feeTierFor } from '../src/domain/cancellation';
import { DEFAULT_CANCELLATION_TIERS } from '../src/domain/pricing';

test('daysBeforeDeparture counts whole days, handles same-day and past dates', () => {
  assert.equal(daysBeforeDeparture('2026-08-10', '2026-08-10'), 0);
  assert.equal(daysBeforeDeparture('2026-08-10', '2026-07-11'), 30);
  assert.equal(daysBeforeDeparture('2026-08-10', '2026-08-11'), -1);
});

test('fee tier boundaries: >= threshold takes the lower tier', () => {
  assert.equal(feeTierFor(30, DEFAULT_CANCELLATION_TIERS).fee_pct, 10);
  assert.equal(feeTierFor(29, DEFAULT_CANCELLATION_TIERS).fee_pct, 25);
  assert.equal(feeTierFor(14, DEFAULT_CANCELLATION_TIERS).fee_pct, 25);
  assert.equal(feeTierFor(13, DEFAULT_CANCELLATION_TIERS).fee_pct, 50);
  assert.equal(feeTierFor(7, DEFAULT_CANCELLATION_TIERS).fee_pct, 50);
  assert.equal(feeTierFor(6, DEFAULT_CANCELLATION_TIERS).fee_pct, 100);
  assert.equal(feeTierFor(-3, DEFAULT_CANCELLATION_TIERS).fee_pct, 100);
});

test('hand-checked: total 24035, paid 24035, 20 days before -> 25% fee 6009, refund 18026', () => {
  const out = cancellationOutcome({
    total_minor: 24035,
    paid_minor: 24035,
    departure_date: '2026-08-10',
    cancel_date: '2026-07-21', // 20 days before
    tiers: DEFAULT_CANCELLATION_TIERS,
  });
  assert.equal(out.days_before, 20);
  assert.equal(out.fee_pct, 25);
  assert.equal(out.fee_minor, 6009); // 24035 * 25% = 6008.75 -> 6009
  assert.equal(out.refund_minor, 18026);
});

test('fee is capped at what was paid; refund never negative', () => {
  const out = cancellationOutcome({
    total_minor: 10000, paid_minor: 500, departure_date: '2026-08-10', cancel_date: '2026-08-09',
    tiers: DEFAULT_CANCELLATION_TIERS,
  });
  assert.equal(out.fee_minor, 500);
  assert.equal(out.refund_minor, 0);
});

test('zero paid means zero refund and zero fee', () => {
  const out = cancellationOutcome({
    total_minor: 10000, paid_minor: 0, departure_date: '2026-08-10', cancel_date: '2026-06-01',
    tiers: DEFAULT_CANCELLATION_TIERS,
  });
  assert.equal(out.fee_minor, 0);
  assert.equal(out.refund_minor, 0);
});
