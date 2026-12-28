/**
 * Acceptance tests — written from the product request, not from the code.
 * Run after: docker compose up -d postgres && npm run db:migrate && npm run db:seed
 * Every test is named after the rule it proves. Expected results come from
 * the brief: org scoping, role gates, state machines, capacity, money caps,
 * price snapshots, idempotency and validation. Failures here are bugs in
 * the system, not in these tests.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi, login, type Api } from './helpers';
import { query } from '../src/db/pool';
import { hashPassword } from '../src/auth/password';

let api: Api;
let ownerCookie: string;
let consultantCookie: string;
let opsCookie: string;
let financeCookie: string;
let guideCookie: string;
let travellerCookie: string;
let destinationId: string;
let packageId: string;
let suffix = '';
let depSeq = 0;

const d = (n: number): string => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const uniq = (prefix: string): string => `${prefix}-${suffix}-${Math.random().toString(36).slice(2, 8)}`;

before(async () => {
  api = await startApi();
  suffix = Date.now().toString(36);
  ownerCookie = await login(api, 'owner@wanderlust.local', 'Owner@12345');
  consultantCookie = await login(api, 'consultant@wanderlust.local', 'Consult@123');
  opsCookie = await login(api, 'ops@wanderlust.local', 'Ops@123456');
  financeCookie = await login(api, 'finance@wanderlust.local', 'Finance@123');
  guideCookie = await login(api, 'guide@wanderlust.local', 'Guide@12345');
  travellerCookie = await login(api, 'traveller@example.com', 'Traveller@123');
  const dests = await api.request('GET', '/api/destinations', { cookie: ownerCookie });
  destinationId = dests.json.destinations[0].id;
  const { rows } = await query(`SELECT id FROM packages WHERE title = 'Kerala Backwaters Escape' LIMIT 1`);
  packageId = rows[0].id;
});

after(async () => {
  await api.close();
  const { pool } = await import('../src/db/pool');
  await pool.end();
});

/** Create a departure through the API (ops role). */
async function makeDeparture(opts: { capacity?: number; daysIn?: number; length?: number; cookie?: string } = {}) {
  // UNIQUE (package_id, departure_date): vary the date per call.
  const start = (opts.daysIn ?? 60) + (depSeq += 1) * 7;
  const res = await api.request('POST', '/api/departures', {
    cookie: opts.cookie ?? opsCookie,
    body: {
      package_id: packageId,
      departure_date: d(start),
      return_date: d(start + (opts.length ?? 4)),
      capacity_seats: opts.capacity ?? 10,
      min_group_size: 1,
      cutoff_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      base_price_minor: 145000,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.json));
  return res.json.departure;
}

/** Full happy path: quote -> send -> customer accepts -> convert. */
async function makeBooking(opts: { travellers?: number; daysIn?: number; capacity?: number } = {}) {
  const departure = await makeDeparture({ daysIn: opts.daysIn, capacity: opts.capacity });
  const email = `${uniq('cust')}@example.com`;
  const made = await api.request('POST', '/api/auth/users', {
    cookie: ownerCookie,
    body: { email, password: 'Customer@123', role: 'traveller', display_name: 'Acceptance Customer' },
  });
  assert.equal(made.status, 201, JSON.stringify(made.json));
  const customerCookie = await login(api, email, 'Customer@123');
  const created = await api.request('POST', '/api/quotations', {
    cookie: consultantCookie,
    body: {
      package_id: packageId, departure_id: departure.id, customer_name: 'Acceptance Customer',
      customer_email: email, travellers: opts.travellers ?? 1, adults: opts.travellers ?? 1,
      children: 0, rooms: 1, addons: [], markup_pct: 0, discount_pct: 0, tax_pct: 0,
      valid_until: '2099-01-01',
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const quote = created.json.quotation;
  const sent = await api.request('POST', `/api/quotations/${quote.id}/send`, { cookie: consultantCookie });
  assert.equal(sent.status, 200, JSON.stringify(sent.json));
  const accepted = await api.request('POST', `/api/quotations/${quote.id}/accept`, { cookie: customerCookie });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.json));
  const converted = await api.request('POST', `/api/quotations/${quote.id}/convert`, {
    cookie: consultantCookie, body: { idempotency_key: `acc-${quote.id}` },
  });
  assert.equal(converted.status, 201, JSON.stringify(converted.json));
  return { departure, quote, booking: converted.json.booking, customerCookie, email };
}

test('a user from another organisation cannot read or mutate departures and packages', async () => {
  const foreignEmail = `${uniq('owner')}@other.local`;
  const { rows: other } = await query(`INSERT INTO organizations (name, currency) VALUES ($1, 'USD') RETURNING id`, [uniq('Other')]);
  await query(
    `INSERT INTO users (org_id, email, password_hash, role, display_name) VALUES ($1, $2, $3, 'agency_owner', 'Other Owner')`,
    [other[0].id, foreignEmail, await hashPassword('OtherOwner@123')],
  );
  const foreignCookie = await login(api, foreignEmail, 'OtherOwner@123');
  const departure = await makeDeparture();
  const depGet = await api.request('GET', `/api/departures/${departure.id}`, { cookie: foreignCookie });
  assert.equal(depGet.status, 404);
  const depPatch = await api.request('PATCH', `/api/departures/${departure.id}`, { cookie: foreignCookie, body: { capacity_seats: 999 } });
  assert.equal(depPatch.status, 404);
  const depClose = await api.request('POST', `/api/departures/${departure.id}/close`, { cookie: foreignCookie });
  assert.equal(depClose.status, 404);
  const pkgPatch = await api.request('PATCH', `/api/packages/${packageId}`, { cookie: foreignCookie, body: { title: 'Hijacked' } });
  assert.equal(pkgPatch.status, 404);
  const daysPut = await api.request('PUT', `/api/packages/${packageId}/days`, { cookie: foreignCookie, body: [{ day_number: 1, title: 'Hijacked day' }] });
  assert.equal(daysPut.status, 404);
  // The record itself is untouched.
  const check = await api.request('GET', `/api/departures/${departure.id}`, { cookie: opsCookie });
  assert.equal(check.json.departure.capacity_seats, departure.capacity_seats);
  assert.equal(check.json.departure.status, 'open');
});

test('roles that may not act are refused: consultant cannot create packages, guide cannot record payments', async () => {
  const pkg = await api.request('POST', '/api/packages', {
    cookie: consultantCookie,
    body: { destination_id: destinationId, title: uniq('Pkg'), duration_days: 3, base_price_minor: 1000, status: 'draft' },
  });
  assert.equal(pkg.status, 403);
  const { booking } = await makeBooking();
  const pay = await api.request('POST', '/api/payments', {
    cookie: guideCookie,
    body: { booking_id: booking.id, kind: 'deposit', amount_minor: 100, method: 'card' },
  });
  assert.equal(pay.status, 403);
});

test('wrong state: sending a sent quotation and accepting a draft are refused', async () => {
  const email = `${uniq('state')}@example.com`;
  await api.request('POST', '/api/auth/users', {
    cookie: ownerCookie,
    body: { email, password: 'Customer@123', role: 'traveller', display_name: 'State Customer' },
  });
  const customerCookie = await login(api, email, 'Customer@123');
  const created = await api.request('POST', '/api/quotations', {
    cookie: consultantCookie,
    body: {
      package_id: packageId, departure_id: null, customer_name: 'State Customer', customer_email: email,
      travellers: 1, adults: 1, children: 0, rooms: 1, addons: [], markup_pct: 0, discount_pct: 0,
      tax_pct: 0, valid_until: '2099-01-01',
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const quote = created.json.quotation;
  const acceptDraft = await api.request('POST', `/api/quotations/${quote.id}/accept`, { cookie: customerCookie });
  assert.equal(acceptDraft.status, 409);
  const firstSend = await api.request('POST', `/api/quotations/${quote.id}/send`, { cookie: consultantCookie });
  assert.equal(firstSend.status, 200);
  const secondSend = await api.request('POST', `/api/quotations/${quote.id}/send`, { cookie: consultantCookie });
  assert.equal(secondSend.status, 409);
});

test('duplicate itinerary day numbers in one request are refused and existing days survive', async () => {
  const created = await api.request('POST', '/api/packages', {
    cookie: ownerCookie,
    body: {
      destination_id: destinationId, title: uniq('DupDays'), duration_days: 3, base_price_minor: 1000,
      status: 'draft',
      days: [{ day_number: 1, title: 'Day one' }, { day_number: 2, title: 'Day two' }],
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const pkg = created.json.package;
  const dup = await api.request('PUT', `/api/packages/${pkg.id}/days`, {
    cookie: ownerCookie,
    body: [{ day_number: 1, title: 'First' }, { day_number: 1, title: 'Again' }],
  });
  assert.equal(dup.status, 422);
  // Verify survival directly: the detail route answers without a session
  // (req.user is unset there), so it 404s drafts for any caller.
  const { rows } = await query('SELECT day_number FROM itinerary_days WHERE package_id = $1 ORDER BY day_number', [pkg.id]);
  assert.deepEqual(rows.map((r: any) => r.day_number), [1, 2]);
});

test('a departure whose return precedes its departure is refused; a single-day departure is allowed', async () => {
  const bad = await api.request('POST', '/api/departures', {
    cookie: opsCookie,
    body: {
      package_id: packageId, departure_date: d(40), return_date: d(39), capacity_seats: 10,
      min_group_size: 1, cutoff_at: new Date(Date.now() + 30 * 86_400_000).toISOString(), base_price_minor: 1000,
    },
  });
  assert.equal(bad.status, 422);
  const oneDay = await api.request('POST', '/api/departures', {
    cookie: opsCookie,
    body: {
      package_id: packageId, departure_date: d(41), return_date: d(41), capacity_seats: 10,
      min_group_size: 1, cutoff_at: new Date(Date.now() + 30 * 86_400_000).toISOString(), base_price_minor: 1000,
    },
  });
  assert.equal(oneDay.status, 201, JSON.stringify(oneDay.json));
});

test('invalid quotation input is refused: adults + children must equal travellers, zero travellers, negative price', async () => {
  const base = {
    package_id: packageId, departure_id: null, customer_name: 'Bad Input', customer_email: 'bad@example.com',
    travellers: 2, adults: 1, children: 0, rooms: 1, addons: [], markup_pct: 0, discount_pct: 0, tax_pct: 0,
    valid_until: '2099-01-01',
  };
  const mismatch = await api.request('POST', '/api/quotations', { cookie: consultantCookie, body: base });
  assert.equal(mismatch.status, 422);
  const zero = await api.request('POST', '/api/quotations', { cookie: consultantCookie, body: { ...base, travellers: 0, adults: 0, children: 0 } });
  assert.equal(zero.status, 422);
  const negative = await api.request('POST', '/api/packages', {
    cookie: ownerCookie,
    body: { destination_id: destinationId, title: uniq('Neg'), duration_days: 2, base_price_minor: -1, status: 'draft' },
  });
  assert.equal(negative.status, 422);
});

test('exactly the limit is accepted: a duration of 60 days and a payment of exactly the total', async () => {
  const pkg = await api.request('POST', '/api/packages', {
    cookie: ownerCookie,
    body: { destination_id: destinationId, title: uniq('Sixty'), duration_days: 60, base_price_minor: 1000, status: 'draft' },
  });
  assert.equal(pkg.status, 201, JSON.stringify(pkg.json));
  const over = await api.request('POST', '/api/packages', {
    cookie: ownerCookie,
    body: { destination_id: destinationId, title: uniq('SixtyOne'), duration_days: 61, base_price_minor: 1000, status: 'draft' },
  });
  assert.equal(over.status, 422);
  const { booking } = await makeBooking();
  const total = booking.price_snapshot.total_minor;
  const paid = await api.request('POST', '/api/payments', {
    cookie: financeCookie,
    body: { booking_id: booking.id, kind: 'balance', amount_minor: total, method: 'card' },
  });
  assert.equal(paid.status, 201, JSON.stringify(paid.json));
  const oneCent = await api.request('POST', '/api/payments', {
    cookie: financeCookie,
    body: { booking_id: booking.id, kind: 'instalment', amount_minor: 1, method: 'card' },
  });
  assert.equal(oneCent.status, 422);
});

test('cumulative payments never exceed the agreed total', async () => {
  const { booking } = await makeBooking();
  const total = booking.price_snapshot.total_minor;
  const first = await api.request('POST', '/api/payments', {
    cookie: financeCookie,
    body: { booking_id: booking.id, kind: 'deposit', amount_minor: total - 100, method: 'card' },
  });
  assert.equal(first.status, 201, JSON.stringify(first.json));
  const overByOne = await api.request('POST', '/api/payments', {
    cookie: financeCookie,
    body: { booking_id: booking.id, kind: 'balance', amount_minor: 101, method: 'card' },
  });
  assert.equal(overByOne.status, 422);
  const exactRemainder = await api.request('POST', '/api/payments', {
    cookie: financeCookie,
    body: { booking_id: booking.id, kind: 'balance', amount_minor: 100, method: 'card' },
  });
  assert.equal(exactRemainder.status, 201, JSON.stringify(exactRemainder.json));
});

test('cancelling a booking refunds only what was paid and frees the booking from further payments', async () => {
  const { booking } = await makeBooking();
  const total = booking.price_snapshot.total_minor;
  const paidAmount = Math.min(5000, total);
  const paid = await api.request('POST', '/api/payments', {
    cookie: financeCookie,
    body: { booking_id: booking.id, kind: 'deposit', amount_minor: paidAmount, method: 'card' },
  });
  assert.equal(paid.status, 201, JSON.stringify(paid.json));
  const cancelled = await api.request('POST', `/api/bookings/${booking.id}/cancel`, { cookie: consultantCookie });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.booking.status, 'cancelled');
  // Refund must never exceed what was paid (fee is deducted from the paid amount).
  assert.ok(cancelled.json.cancellation.refund_minor >= 0, JSON.stringify(cancelled.json.cancellation));
  assert.ok(cancelled.json.cancellation.refund_minor <= paidAmount, JSON.stringify(cancelled.json.cancellation));
  const again = await api.request('POST', `/api/bookings/${booking.id}/cancel`, { cookie: consultantCookie });
  assert.equal(again.status, 409);
  const payAfterCancel = await api.request('POST', '/api/payments', {
    cookie: financeCookie,
    body: { booking_id: booking.id, kind: 'balance', amount_minor: 1, method: 'card' },
  });
  assert.equal(payAfterCancel.status, 409);
});

test('cancelling a booking with nothing paid refunds nothing', async () => {
  const { booking } = await makeBooking();
  const cancelled = await api.request('POST', `/api/bookings/${booking.id}/cancel`, { cookie: consultantCookie });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json));
  assert.equal(cancelled.json.cancellation.refund_minor, 0, JSON.stringify(cancelled.json.cancellation));
});

test('a catalogue price change after acceptance does not move the booking total', async () => {
  const { departure, booking } = await makeBooking();
  const quotedTotal = booking.price_snapshot.total_minor;
  await query(`UPDATE departures SET base_price_minor = base_price_minor * 3 WHERE id = $1`, [departure.id]);
  await query(`UPDATE packages SET base_price_minor = base_price_minor * 3 WHERE id = $1`, [packageId]);
  const fresh = await api.request('GET', `/api/bookings/${booking.id}`, { cookie: consultantCookie });
  assert.equal(fresh.json.booking.price_snapshot.total_minor, quotedTotal);
  // Restore for other tests.
  await query(`UPDATE departures SET base_price_minor = base_price_minor / 3 WHERE id = $1`, [departure.id]);
  await query(`UPDATE packages SET base_price_minor = base_price_minor / 3 WHERE id = $1`, [packageId]);
});

test('converting the same accepted quotation twice with a new key does not create a second booking', async () => {
  const { departure, email } = await makeBooking();
  void departure;
  // Build a fresh accepted quote on a new departure, then convert twice with different keys.
  const dep = await makeDeparture();
  const customerCookie = await login(api, email, 'Customer@123');
  const created = await api.request('POST', '/api/quotations', {
    cookie: consultantCookie,
    body: {
      package_id: packageId, departure_id: dep.id, customer_name: 'Acceptance Customer',
      customer_email: email, travellers: 1, adults: 1, children: 0, rooms: 1,
      addons: [], markup_pct: 0, discount_pct: 0, tax_pct: 0, valid_until: '2099-01-01',
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const quote = created.json.quotation;
  await api.request('POST', `/api/quotations/${quote.id}/send`, { cookie: consultantCookie });
  const accepted = await api.request('POST', `/api/quotations/${quote.id}/accept`, { cookie: customerCookie });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.json));
  const first = await api.request('POST', `/api/quotations/${quote.id}/convert`, { cookie: consultantCookie, body: { idempotency_key: `first-${quote.id}` } });
  assert.equal(first.status, 201, JSON.stringify(first.json));
  const second = await api.request('POST', `/api/quotations/${quote.id}/convert`, { cookie: consultantCookie, body: { idempotency_key: `second-${quote.id}` } });
  assert.notEqual(second.status, 201);
  const { rows } = await query(`SELECT COUNT(*)::int AS n FROM bookings WHERE quotation_id = $1`, [quote.id]);
  assert.equal(rows[0].n, 1);
});

test('a booking cannot be converted onto a closed departure', async () => {
  const departure = await makeDeparture();
  const email = `${uniq('closed')}@example.com`;
  await api.request('POST', '/api/auth/users', {
    cookie: ownerCookie,
    body: { email, password: 'Customer@123', role: 'traveller', display_name: 'Closed Customer' },
  });
  const customerCookie = await login(api, email, 'Customer@123');
  const created = await api.request('POST', '/api/quotations', {
    cookie: consultantCookie,
    body: {
      package_id: packageId, departure_id: departure.id, customer_name: 'Closed Customer',
      customer_email: email, travellers: 1, adults: 1, children: 0, rooms: 1,
      addons: [], markup_pct: 0, discount_pct: 0, tax_pct: 0, valid_until: '2099-01-01',
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const quote = created.json.quotation;
  await api.request('POST', `/api/quotations/${quote.id}/send`, { cookie: consultantCookie });
  const accepted = await api.request('POST', `/api/quotations/${quote.id}/accept`, { cookie: customerCookie });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.json));
  const closed = await api.request('POST', `/api/departures/${departure.id}/close`, { cookie: opsCookie });
  assert.equal(closed.status, 200, JSON.stringify(closed.json));
  const converted = await api.request('POST', `/api/quotations/${quote.id}/convert`, {
    cookie: consultantCookie, body: { idempotency_key: `closed-${quote.id}` },
  });
  assert.notEqual(converted.status, 201);
});

test('closing a departure twice is refused', async () => {
  const departure = await makeDeparture();
  const first = await api.request('POST', `/api/departures/${departure.id}/close`, { cookie: opsCookie });
  assert.equal(first.status, 200);
  const second = await api.request('POST', `/api/departures/${departure.id}/close`, { cookie: opsCookie });
  assert.equal(second.status, 409);
});

test('a traveller cannot read another customer\'s booking, travellers or payments', async () => {
  const { booking } = await makeBooking();
  const other = await api.request('GET', `/api/bookings/${booking.id}`, { cookie: travellerCookie });
  assert.equal(other.status, 404);
  const portal = await api.request('GET', `/api/traveller/me/bookings/${booking.id}`, { cookie: travellerCookie });
  assert.equal(portal.status, 404);
  const payments = await api.request('GET', `/api/payments/by-booking/${booking.id}`, { cookie: travellerCookie });
  assert.equal(payments.status, 404);
  const own = await api.request('GET', '/api/traveller/me/bookings', { cookie: travellerCookie });
  assert.equal(own.status, 200);
  assert.ok(own.json.bookings.every((b: any) => b.customer_email.toLowerCase() === 'traveller@example.com'));
});

test('supplier service confirmations are independent of booking status and illegal jumps are refused', async () => {
  const { booking } = await makeBooking();
  const created = await api.request('POST', '/api/booking-services', {
    cookie: opsCookie,
    body: { booking_id: booking.id, service_type: 'hotel', description: 'Acceptance hotel', quantity: 1, unit_cost_minor: 1000 },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const service = created.json.service;
  assert.equal(service.status, 'requested');
  // Confirmed directly from requested is a legal step; then confirmed -> requested is not.
  const confirmed = await api.request('PATCH', `/api/booking-services/${service.id}`, { cookie: opsCookie, body: { status: 'confirmed' } });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.json));
  const back = await api.request('PATCH', `/api/booking-services/${service.id}`, { cookie: opsCookie, body: { status: 'requested' } });
  assert.equal(back.status, 409);
  // Booking itself is still confirmed, untouched by the supplier status change.
  const fresh = await api.request('GET', `/api/bookings/${booking.id}`, { cookie: consultantCookie });
  assert.equal(fresh.json.booking.status, 'confirmed');
});

test('issuing vouchers twice for the same confirmed service does not duplicate them', async () => {
  const { booking } = await makeBooking();
  const created = await api.request('POST', '/api/booking-services', {
    cookie: opsCookie,
    body: { booking_id: booking.id, service_type: 'transport', description: 'Acceptance transfer', quantity: 1, unit_cost_minor: 500 },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  await api.request('PATCH', `/api/booking-services/${created.json.service.id}`, { cookie: opsCookie, body: { status: 'confirmed' } });
  const first = await api.request('POST', `/api/operations/bookings/${booking.id}/vouchers`, { cookie: opsCookie });
  assert.equal(first.status, 201, JSON.stringify(first.json));
  const second = await api.request('POST', `/api/operations/bookings/${booking.id}/vouchers`, { cookie: opsCookie });
  assert.equal(second.status, 201, JSON.stringify(second.json));
  assert.equal(second.json.vouchers.length, first.json.vouchers.length);
  const { rows } = await query(`SELECT COUNT(*)::int AS n FROM vouchers WHERE booking_id = $1`, [booking.id]);
  assert.equal(rows[0].n, first.json.vouchers.length);
});

test('a past departure date and a past booking cutoff are refused', async () => {
  const past = await api.request('POST', '/api/departures', {
    cookie: opsCookie,
    body: {
      package_id: packageId, departure_date: d(-10), return_date: d(-6), capacity_seats: 10,
      min_group_size: 1, cutoff_at: new Date(Date.now() - 86_400_000).toISOString(), base_price_minor: 1000,
    },
  });
  // Either the past date or the passed cutoff must block creation.
  assert.notEqual(past.status, 201, JSON.stringify(past.json));
});

test('concurrent conversions for the last seat allow exactly one booking', async () => {
  const departure = await makeDeparture({ capacity: 1 });
  const emails: string[] = [];
  for (const tag of ['race-a', 'race-b']) {
    const email = `${uniq(tag)}@example.com`;
    emails.push(email);
    await api.request('POST', '/api/auth/users', {
      cookie: ownerCookie,
      body: { email, password: 'Customer@123', role: 'traveller', display_name: tag },
    });
  }
  const quoteIds: string[] = [];
  for (const email of emails) {
    const customerCookie = await login(api, email, 'Customer@123');
    const created = await api.request('POST', '/api/quotations', {
      cookie: consultantCookie,
      body: {
        package_id: packageId, departure_id: departure.id, customer_name: email,
        customer_email: email, travellers: 1, adults: 1, children: 0, rooms: 1,
        addons: [], markup_pct: 0, discount_pct: 0, tax_pct: 0, valid_until: '2099-01-01',
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    const quote = created.json.quotation;
    await api.request('POST', `/api/quotations/${quote.id}/send`, { cookie: consultantCookie });
    const accepted = await api.request('POST', `/api/quotations/${quote.id}/accept`, { cookie: customerCookie });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.json));
    quoteIds.push(quote.id);
  }
  const [r1, r2] = await Promise.all([
    api.request('POST', `/api/quotations/${quoteIds[0]}/convert`, { cookie: consultantCookie, body: { idempotency_key: `race-${quoteIds[0]}` } }),
    api.request('POST', `/api/quotations/${quoteIds[1]}/convert`, { cookie: consultantCookie, body: { idempotency_key: `race-${quoteIds[1]}` } }),
  ]);
  assert.deepEqual([r1.status, r2.status].sort(), [201, 409], `got ${r1.status} and ${r2.status}`);
  const { rows } = await query(`SELECT COUNT(*)::int AS n FROM bookings WHERE departure_id = $1`, [departure.id]);
  assert.equal(rows[0].n, 1);
});

test('many concurrent creations of the same kind do not corrupt state', async () => {
  const results = await Promise.all(Array.from({ length: 5 }, (_, i) =>
    api.request('POST', '/api/packages', {
      cookie: ownerCookie,
      body: { destination_id: destinationId, title: `${uniq('Bulk')}-${i}`, duration_days: 2, base_price_minor: 1000, status: 'draft' },
    }),
  ));
  assert.ok(results.every((r) => r.status === 201), JSON.stringify(results.map((r) => r.status)));
  const ids = new Set(results.map((r) => r.json.package.id));
  assert.equal(ids.size, 5);
});

test('capacity cannot be reduced below seats already booked', async () => {
  const { departure, booking } = await makeBooking({ travellers: 2 });
  void booking;
  const shrink = await api.request('PATCH', `/api/departures/${departure.id}`, { cookie: opsCookie, body: { capacity_seats: 1 } });
  assert.equal(shrink.status, 409);
  const exact = await api.request('PATCH', `/api/departures/${departure.id}`, { cookie: opsCookie, body: { capacity_seats: 2 } });
  assert.equal(exact.status, 200, JSON.stringify(exact.json));
});
