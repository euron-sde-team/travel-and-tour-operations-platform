import { PoolClient } from 'pg';
import { conflict, notFound, unprocessable } from '../http/errors';
import { query, withTransaction } from '../db/pool';
import { audit } from '../db/audit';
import { priceQuote, DEFAULT_POLICY, type PriceBreakdown } from '../domain/pricing';
import { seatsTaken } from '../routes/departures';
import type { AuthedUser } from '../auth/types';
import { assertOrgAccess } from '../auth/scoped';

/** Compute the current price for a quote body from server-side prices. */
export async function computeQuotePrice(input: {
  package_id: string;
  departure_id: string | null;
  org_id: string;
  travellers: number;
  addons: Array<{ name: string; unit_price_minor: number; quantity: number }>;
  markup_pct: number;
  discount_pct: number;
  tax_pct: number;
}): Promise<{ breakdown: PriceBreakdown; currency: string; base_price_minor: number }> {
  const priceRow = input.departure_id
    ? await query<{ base_price_minor: string; currency: string }>(
        `SELECT d.base_price_minor, p.currency FROM departures d JOIN packages p ON p.id = d.package_id
         WHERE d.id = $1 AND d.org_id = $2`, [input.departure_id, input.org_id])
    : await query<{ base_price_minor: string; currency: string }>(
        'SELECT base_price_minor, currency FROM packages WHERE id = $1 AND org_id = $2', [input.package_id, input.org_id]);
  if (!priceRow.rows[0]) throw notFound('Package or departure not found');
  const breakdown = priceQuote({
    base_price_minor: Number(priceRow.rows[0].base_price_minor),
    travellers: input.travellers,
    addons: input.addons,
    markup_pct: input.markup_pct,
    discount_pct: input.discount_pct,
    tax_pct: input.tax_pct,
    deposit_pct: DEFAULT_POLICY.deposit_pct,
    currency: priceRow.rows[0].currency,
  });
  return { breakdown, currency: priceRow.rows[0].currency, base_price_minor: Number(priceRow.rows[0].base_price_minor) };
}

interface ConvertResult {
  booking: Record<string, unknown>;
  replayed: boolean;
}

/**
 * Convert an accepted quotation into a booking. Runs in one transaction
 * holding a row lock on the departure, so concurrent conversions cannot
 * oversell seats. Idempotent per caller + Idempotency-Key.
 */
export async function convertQuotation(
  user: AuthedUser,
  quotationId: string,
  idempotencyKey?: string,
): Promise<ConvertResult> {
  const requestHash = `convert:${quotationId}`;
  return withTransaction(async (client) => {
    if (idempotencyKey) {
      const { rows: existing } = await client.query(
        'SELECT * FROM idempotency_keys WHERE user_id = $1 AND key = $2', [user.id, idempotencyKey]);
      if (existing[0]) {
        if (existing[0].request_hash !== requestHash) {
          throw conflict('Idempotency-Key was already used with a different request', 'idempotency_key_reuse');
        }
        return { booking: existing[0].response_json as Record<string, unknown>, replayed: true };
      }
    }

    const { rows: quotes } = await client.query(
      'SELECT * FROM quotations WHERE id = $1 FOR UPDATE', [quotationId]);
    const quote = quotes[0];
    if (!quote) throw notFound('Quotation not found');
    assertOrgAccess(user, quote.org_id);
    if (quote.status === 'converted') throw conflict('Quotation already converted to a booking');
    if (quote.status !== 'accepted') throw conflict(`Quotation must be accepted before conversion (status: ${quote.status})`);
    if (!quote.departure_id) throw unprocessable('Quotation has no departure; pick a departure before converting');

    // Lock the departure row first (consistent lock order: quotation then departure).
    const { rows: deps } = await client.query(
      'SELECT * FROM departures WHERE id = $1 FOR UPDATE', [quote.departure_id]);
    const dep = deps[0];
    if (!dep) throw notFound('Departure not found');
    if (dep.status !== 'open') throw conflict(`Departure is ${dep.status}; bookings are closed`);
    if (new Date(dep.cutoff_at).getTime() <= Date.now()) throw conflict('Departure booking cut-off has passed');

    const taken = await seatsTaken({ query: (t, p) => client.query(t, p as never[]) }, dep.id);
    if (taken + quote.travellers > dep.capacity_seats) {
      throw conflict(`Not enough seats: ${dep.capacity_seats - taken} of ${dep.capacity_seats} remaining, ${quote.travellers} requested`);
    }

    const snapshot: PriceBreakdown = quote.price_snapshot;
    const { rows: refs } = await client.query(
      "SELECT COALESCE(MAX(CAST(SUBSTRING(reference FROM 'TT-[0-9]{4}-([0-9]+)') AS int)), 0) AS last FROM bookings WHERE reference LIKE 'TT-%'",
    );
    const year = new Date().getUTCFullYear();
    const reference = `TT-${year}-${String(Number(refs[0].last) + 1).padStart(4, '0')}`;

    const { rows: inserted } = await client.query(
      `INSERT INTO bookings (org_id, quotation_id, reference, customer_name, customer_email, departure_id,
         travellers, adults, children, rooms, price_snapshot, cancellation_policy_snapshot)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [quote.org_id, quote.id, reference, quote.customer_name, quote.customer_email, quote.departure_id,
       quote.travellers, quote.adults, quote.children, quote.rooms,
       JSON.stringify(snapshot), JSON.stringify(DEFAULT_POLICY)],
    );
    await client.query(`UPDATE quotations SET status = 'converted' WHERE id = $1`, [quote.id]);
    await audit(client, user, 'booking', inserted[0].id, 'booking.created_from_quotation', { reference, quotation_id: quote.id });

    if (idempotencyKey) {
      await client.query(
        `INSERT INTO idempotency_keys (user_id, key, request_hash, response_json) VALUES ($1, $2, $3, $4)`,
        [user.id, idempotencyKey, requestHash, JSON.stringify(inserted[0])],
      );
    }
    return { booking: inserted[0] as Record<string, unknown>, replayed: false };
  });
}

export async function loadBookingForUser(db: PoolClient | typeof query, id: string, user: AuthedUser) {
  const result = typeof db === 'function' ? await (db as typeof query)('SELECT * FROM bookings WHERE id = $1', [id])
    : await db.query('SELECT * FROM bookings WHERE id = $1', [id]);
  const booking = result.rows[0];
  if (!booking) throw notFound('Booking not found');
  assertOrgAccess(user, booking.org_id);
  return booking;
}
