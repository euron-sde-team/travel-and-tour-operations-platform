/**
 * API integration tests against a real Postgres. Run after:
 *   docker compose up -d postgres && npm run db:migrate && npm run db:seed
 * Tests use the deterministic seed accounts. Use `npm run test` (all).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi, login, type Api } from './helpers';
import { query } from '../src/db/pool';
import { hashPassword } from '../src/auth/password';

let api: Api;
let ownerCookie: string;
let consultantCookie: string;
let financeCookie: string;
let travellerCookie: string;
let guideCookie: string;
let keralaDepId: string;
let keralaPkgId: string;

before(async () => {
  api = await startApi();
  ownerCookie = await login(api, 'owner@wanderlust.local', 'Owner@12345');
  consultantCookie = await login(api, 'consultant@wanderlust.local', 'Consult@123');
  financeCookie = await login(api, 'finance@wanderlust.local', 'Finance@123');
  travellerCookie = await login(api, 'traveller@example.com', 'Traveller@123');
  guideCookie = await login(api, 'guide@wanderlust.local', 'Guide@12345');
  const { rows } = await query(`SELECT d.id, d.package_id FROM departures d JOIN packages p ON p.id = d.package_id
    WHERE p.title = 'Kerala Backwaters Escape' ORDER BY d.departure_date LIMIT 1`);
  keralaDepId = rows[0].id;
  keralaPkgId = rows[0].package_id;
});

after(async () => {
  await api.close();
  const { pool } = await import('../src/db/pool');
  await pool.end();
});

test('health reports database up', async () => {
  const res = await api.request('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.database, 'up');
});

test('unauthenticated requests are refused', async () => {
  const res = await api.request('GET', '/api/bookings');
  assert.equal(res.status, 401);
});

test('guide cannot read financial records', async () => {
  const res = await api.request('GET', '/api/finance/summary', { cookie: guideCookie });
  assert.equal(res.status, 403);
});

test('traveller sees only bookings in their own name', async () => {
  const res = await api.request('GET', '/api/bookings', { cookie: travellerCookie });
  assert.equal(res.status, 200);
  assert.ok(res.json.bookings.every((b: any) => b.customer_email.toLowerCase() === 'traveller@example.com'));
});

test('finance can see the finance summary', async () => {
  const res = await api.request('GET', '/api/finance/summary', { cookie: financeCookie });
  assert.equal(res.status, 200);
  assert.ok(res.json.collections_minor >= 0);
});

test('public catalogue exposes only published packages', async () => {
  const res = await api.request('GET', '/api/packages/public');
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.json.packages));
  assert.ok(res.json.packages.length > 0);
  assert.ok(res.json.packages.every((p: any) => p.status === 'published'));
  // The authenticated list is org-scoped and may include drafts.
  const staff = await api.request('GET', '/api/packages', { cookie: consultantCookie });
  assert.equal(staff.status, 200);
  assert.ok(Array.isArray(staff.json.packages));
});

test('quote flow: create, send, accept, convert freezes the price', async () => {
  const created = await api.request('POST', '/api/quotations', {
    cookie: consultantCookie,
    body: {
      package_id: keralaPkgId, departure_id: keralaDepId, customer_name: 'Test Customer',
      customer_email: 'test.customer@example.com', travellers: 2, adults: 2, children: 0, rooms: 1,
      addons: [], markup_pct: 0, discount_pct: 0, tax_pct: 0, valid_until: '2099-01-01',
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const quote = created.json.quotation;
  const quotedTotal = quote.price_snapshot.total_minor;

  const sent = await api.request('POST', `/api/quotations/${quote.id}/send`, { cookie: consultantCookie });
  assert.equal(sent.json.quotation.status, 'sent');

  // A different traveller cannot accept this quote.
  const wrongAccept = await api.request('POST', `/api/quotations/${quote.id}/accept`, { cookie: travellerCookie });
  assert.equal(wrongAccept.status, 404);

  // Changing the package price must not move the quoted total.
  await query(`UPDATE packages SET base_price_minor = base_price_minor * 2 WHERE id = $1`, [keralaPkgId]);
  const fresh = await api.request('GET', `/api/quotations/${quote.id}`, { cookie: consultantCookie });
  assert.equal(fresh.json.quotation.price_snapshot.total_minor, quotedTotal);

  // Create a traveller account for the customer so they can accept.
  const made = await api.request('POST', '/api/auth/users', {
    cookie: ownerCookie,
    body: { email: 'test.customer@example.com', password: 'Customer@123', role: 'traveller', display_name: 'Test Customer' },
  });
  assert.equal(made.status, 201, JSON.stringify(made.json));
  const customerCookie = await login(api, 'test.customer@example.com', 'Customer@123');
  const accepted = await api.request('POST', `/api/quotations/${quote.id}/accept`, { cookie: customerCookie });
  assert.equal(accepted.json.quotation.status, 'accepted');

  const converted = await api.request('POST', `/api/quotations/${quote.id}/convert`, {
    cookie: consultantCookie,
    body: { idempotency_key: `test-${quote.id}` },
  });
  assert.equal(converted.status, 201, JSON.stringify(converted.json));
  assert.equal(converted.json.booking.price_snapshot.total_minor, quotedTotal);
  assert.match(converted.json.booking.reference, /^TT-\d{4}-\d{4}$/);

  // Replaying conversion is idempotent.
  const replay = await api.request('POST', `/api/quotations/${quote.id}/convert`, {
    cookie: consultantCookie,
    body: { idempotency_key: `test-${quote.id}` },
  });
  assert.equal(replay.json.booking.id, converted.json.booking.id);

  await query(`UPDATE packages SET base_price_minor = base_price_minor / 2 WHERE id = $1`, [keralaPkgId]);
});

test('overpayment is refused', async () => {
  const { rows } = await query(`SELECT id, price_snapshot FROM bookings ORDER BY created_at DESC LIMIT 1`);
  const booking = rows[0];
  const res = await api.request('POST', '/api/payments', {
    cookie: financeCookie,
    body: { booking_id: booking.id, kind: 'balance', amount_minor: booking.price_snapshot.total_minor + 1, method: 'card' },
  });
  assert.equal(res.status, 422);
});

test('operations can generate manifest and vouchers for a departure', async () => {
  const opsCookie = await login(api, 'ops@wanderlust.local', 'Ops@123456');
  const manifest = await api.request('GET', `/api/operations/departures/${keralaDepId}/manifest`, { cookie: opsCookie });
  assert.equal(manifest.status, 200);
  assert.ok(Array.isArray(manifest.json.manifest));
  const { rows } = await query(`SELECT id FROM bookings WHERE departure_id = $1 LIMIT 1`, [keralaDepId]);
  const vouchers = await api.request('GET', `/api/operations/bookings/${rows[0].id}/vouchers`, { cookie: opsCookie });
  assert.equal(vouchers.status, 200);
  assert.ok(Array.isArray(vouchers.json.vouchers));
});

test('a user from another organisation cannot mutate packages or departures', async () => {
  // Second agency, created directly (no endpoint for creating organisations).
  const { rows: other } = await query(
    `INSERT INTO organizations (name, currency) VALUES ('Other Travels', 'USD') RETURNING id`,
  );
  await query(
    `INSERT INTO users (org_id, email, password_hash, role, display_name) VALUES ($1, $2, $3, 'agency_owner', 'Other Owner')`,
    [other[0].id, 'owner@other.local', await hashPassword('OtherOwner@123')],
  );
  const foreignCookie = await login(api, 'owner@other.local', 'OtherOwner@123');

  // PATCH package, PUT days, PATCH departure and close departure: all 404.
  const pkgPatch = await api.request('PATCH', `/api/packages/${keralaPkgId}`, { cookie: foreignCookie, body: { title: 'Hijacked' } });
  assert.equal(pkgPatch.status, 404);
  const daysPut = await api.request('PUT', `/api/packages/${keralaPkgId}/days`, {
    cookie: foreignCookie,
    body: [{ day_number: 1, title: 'Hijacked day' }],
  });
  assert.equal(daysPut.status, 404);
  const depPatch = await api.request('PATCH', `/api/departures/${keralaDepId}`, { cookie: foreignCookie, body: { capacity_seats: 999 } });
  assert.equal(depPatch.status, 404);
  const depClose = await api.request('POST', `/api/departures/${keralaDepId}/close`, { cookie: foreignCookie });
  assert.equal(depClose.status, 404);

  // The owning org's owner can do the same operations.
  const ownPatch = await api.request('PATCH', `/api/packages/${keralaPkgId}`, { cookie: ownerCookie, body: { title: 'Kerala Backwaters Escape' } });
  assert.equal(ownPatch.status, 200, JSON.stringify(ownPatch.json));
  const depGet = await api.request('GET', `/api/departures/${keralaDepId}`, { cookie: ownerCookie });
  assert.equal(depGet.status, 200);
  assert.equal(depGet.json.departure.status, 'open');
});
