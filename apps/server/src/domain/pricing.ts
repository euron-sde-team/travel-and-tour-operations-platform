/**
 * Pure pricing engine. All money is integer minor units (cents).
 * Every percentage step is rounded half-up to the nearest minor unit.
 * The engine never reads the database: callers pass the CURRENT prices,
 * and the result is frozen into a snapshot on accept/convert so later
 * catalogue edits cannot change agreed prices.
 */

export interface AddonLine {
  name: string;
  unit_price_minor: number;
  quantity: number;
}

export interface PriceInput {
  base_price_minor: number; // per traveller
  travellers: number;
  addons: AddonLine[];
  markup_pct: number;
  discount_pct: number;
  tax_pct: number;
  deposit_pct: number; // share of the total that is the deposit
}

export interface PriceBreakdown {
  base_total_minor: number;
  addons_total_minor: number;
  subtotal_minor: number;
  markup_amount_minor: number;
  discount_amount_minor: number;
  tax_amount_minor: number;
  total_minor: number;
  deposit_minor: number;
  balance_minor: number;
  markup_pct: number;
  discount_pct: number;
  tax_pct: number;
  deposit_pct: number;
  base_price_minor: number;
  travellers: number;
  addons: AddonLine[];
  currency: string;
}

export function roundHalfUp(value: number): number {
  return Math.floor(value + 0.5);
}

export function pctOf(amountMinor: number, pct: number): number {
  return roundHalfUp((amountMinor * pct) / 100);
}

export function priceQuote(input: PriceInput & { currency: string }): PriceBreakdown {
  if (!Number.isInteger(input.base_price_minor) || input.base_price_minor < 0) {
    throw new Error('base_price_minor must be a non-negative integer');
  }
  if (!Number.isInteger(input.travellers) || input.travellers <= 0) {
    throw new Error('travellers must be a positive integer');
  }
  if (input.markup_pct < 0 || input.discount_pct < 0 || input.discount_pct > 100 || input.tax_pct < 0) {
    throw new Error('percentages must be valid (discount <= 100)');
  }
  if (input.deposit_pct < 0 || input.deposit_pct > 100) {
    throw new Error('deposit_pct must be between 0 and 100');
  }
  for (const a of input.addons) {
    if (!Number.isInteger(a.unit_price_minor) || a.unit_price_minor < 0 || !Number.isInteger(a.quantity) || a.quantity <= 0) {
      throw new Error(`Invalid addon line: ${a.name}`);
    }
  }

  const baseTotal = input.base_price_minor * input.travellers;
  const addonsTotal = input.addons.reduce((sum, a) => sum + a.unit_price_minor * a.quantity, 0);
  const subtotal = baseTotal + addonsTotal;
  const markupAmount = pctOf(subtotal, input.markup_pct);
  const afterMarkup = subtotal + markupAmount;
  const discountAmount = pctOf(afterMarkup, input.discount_pct);
  const afterDiscount = afterMarkup - discountAmount;
  const taxAmount = pctOf(afterDiscount, input.tax_pct);
  const total = afterDiscount + taxAmount;
  const deposit = pctOf(total, input.deposit_pct);

  return {
    base_total_minor: baseTotal,
    addons_total_minor: addonsTotal,
    subtotal_minor: subtotal,
    markup_amount_minor: markupAmount,
    discount_amount_minor: discountAmount,
    tax_amount_minor: taxAmount,
    total_minor: total,
    deposit_minor: deposit,
    balance_minor: total - deposit,
    markup_pct: input.markup_pct,
    discount_pct: input.discount_pct,
    tax_pct: input.tax_pct,
    deposit_pct: input.deposit_pct,
    base_price_minor: input.base_price_minor,
    travellers: input.travellers,
    addons: input.addons.map((a) => ({ ...a })),
    currency: input.currency,
  };
}

/** Default cancellation policy: tiers by whole days before departure. */
export interface CancellationTier {
  min_days_before: number; // >= this many days before departure
  fee_pct: number;
}

export const DEFAULT_CANCELLATION_TIERS: CancellationTier[] = [
  { min_days_before: 30, fee_pct: 10 },
  { min_days_before: 14, fee_pct: 25 },
  { min_days_before: 7, fee_pct: 50 },
  { min_days_before: 0, fee_pct: 100 },
];

export const DEFAULT_POLICY = {
  deposit_pct: 20,
  cancellation_tiers: DEFAULT_CANCELLATION_TIERS,
  notes: 'Fees are calculated from the policy snapshot stored on the booking.',
};
