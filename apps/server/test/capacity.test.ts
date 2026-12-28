/**
 * Concurrency test: two conversions race for the last seats on a departure.
 * Only one may win; the other gets a 409. This exercises the FOR UPDATE
 * departure lock + seats_taken guard in convertQuotation.
 * Requires a seeded/migrated Postgres (see api.test.ts header).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi, login, type Api } from './helpers';
import { query } from '../src/db/pool';

let api: Api;
let consultantCookie: string;

before(async () => {
  api = await startApi();
  consultantCookie = await login(api, 'consultant@wanderlust.local', 'Consult@123');
  // One-seat departure for the race.
  const { rows: pkg } = await query(`SELECT id, org_id FROM packages WHERE title = 'Rajasthan Heritage Trail' LIMIT 1`);
  await query(
    `INSERT INTO departures (package_id, org_id, departure_date, return_date, capacity_seats, min_group_size, cutoff_at, base_price_minor)
     VALUES ($1, $2, CURRENT_DATE + INTERVAL '60 days', CURRENT_DATE + INTERVAL '66 days', 1, 1,
             now() + INTERVAL '30 days', 165000)`,
    [pkg[0].id, pkg[0].org_id],
  );
});

after(async () => {
  await api.close();
  const { pool } = await import('../src/db/pool');
  await pool.end();
});

async function makeAcceptedQuote(departureId: string, email: string): Promise<string> {
  const { rows: dep } = await query('SELECT * FROM departures WHERE id = $1', [departureId]);
  const { rows: org } = await query('SELECT id FROM organizations LIMIT 1');
  const created = await api.request('POST', '/api/quotations', {
    cookie: consultantCookie,
    body: {
      package_id: dep[0].package_id, departure_id: departureId, customer_name: email,
      customer_email: email, travellers: 1, adults: 1, children: 0, rooms: 1,
      addons: [], markup_pct: 0, discount_pct: 0, tax_pct: 0, valid_until: '2099-01-01',
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const quote = created.json.quotation;
  await api.request('POST', `/api/quotations/${quote.id}/send`, { cookie: consultantCookie });
  await query(`UPDATE quotations SET status = 'accepted', accepted_at = now() WHERE id = $1`, [quote.id]);
  void org;
  return quote.id;
}

test('concurrent conversions cannot exceed departure capacity', async () => {
  const { rows: dep } = await query(
    `SELECT id FROM departures WHERE capacity_seats = 1 AND (SELECT COUNT(*) FROM bookings WHERE departure_id = departures.id) = 0 LIMIT 1`);
  const departureId = dep[0].id;
  const q1 = await makeAcceptedQuote(departureId, 'race1@example.com');
  const q2 = await makeAcceptedQuote(departureId, 'race2@example.com');

  const [r1, r2] = await Promise.all([
    api.request('POST', `/api/quotations/${q1}/convert`, { cookie: consultantCookie, body: { idempotency_key: `race-${q1}` } }),
    api.request('POST', `/api/quotations/${q2}/convert`, { cookie: consultantCookie, body: { idempotency_key: `race-${q2}` } }),
  ]);

  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [201, 409], `expected one winner and one 409, got ${r1.status} and ${r2.status}`);
  const { rows } = await query('SELECT COUNT(*)::int AS n FROM bookings WHERE departure_id = $1', [departureId]);
  assert.equal(rows[0].n, 1);
});
