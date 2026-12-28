import { pctOf, type CancellationTier } from './pricing';

/** Whole days from `fromDate` to `departureDate` (date-only, UTC). Negative if past. */
export function daysBeforeDeparture(departureDate: string, fromDate: string): number {
  const dep = Date.parse(`${departureDate}T00:00:00Z`);
  const from = Date.parse(`${fromDate}T00:00:00Z`);
  return Math.floor((dep - from) / 86_400_000);
}

/** Highest tier whose min_days_before is met by the given days-before count. */
export function feeTierFor(daysBefore: number, tiers: CancellationTier[]): CancellationTier {
  const sorted = [...tiers].sort((a, b) => b.min_days_before - a.min_days_before);
  for (const tier of sorted) {
    if (daysBefore >= tier.min_days_before) return tier;
  }
  return sorted[sorted.length - 1] ?? { min_days_before: 0, fee_pct: 100 };
}

export interface CancellationResult {
  days_before: number;
  fee_pct: number;
  fee_minor: number;
  refund_minor: number;
  paid_minor: number;
  total_minor: number;
}

/**
 * Fee is charged on the agreed total; refund is what was actually paid
 * minus the fee, never negative and never more than was paid.
 */
export function cancellationOutcome(input: {
  total_minor: number;
  paid_minor: number;
  departure_date: string;
  cancel_date: string;
  tiers: CancellationTier[];
}): CancellationResult {
  const daysBefore = daysBeforeDeparture(input.departure_date, input.cancel_date);
  const tier = feeTierFor(daysBefore, input.tiers);
  const fee = Math.min(pctOf(input.total_minor, tier.fee_pct), input.paid_minor);
  return {
    days_before: daysBefore,
    fee_pct: tier.fee_pct,
    fee_minor: fee,
    refund_minor: Math.max(0, input.paid_minor - fee),
    paid_minor: input.paid_minor,
    total_minor: input.total_minor,
  };
}
