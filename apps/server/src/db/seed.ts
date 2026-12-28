/**
 * Deterministic seed for local development. Truncates all application
 * tables and rebuilds a demo agency with users, packages, departures and
 * one accepted quotation converted to a booking with a deposit paid.
 * Never runs in production.
 *
 * Demo accounts (all passwords are clearly labelled dev passwords):
 *   admin@travel.local        Admin@12345      platform administrator
 *   owner@wanderlust.local    Owner@12345      agency owner
 *   consultant@wanderlust.local Consult@123    travel consultant
 *   ops@wanderlust.local      Ops@123456       operations coordinator
 *   finance@wanderlust.local  Finance@123      finance user
 *   guide@wanderlust.local    Guide@12345      tour guide
 *   traveller@example.com     Traveller@123    customer
 */
import { query, pool, withTransaction } from './pool';
import { runMigrations } from './migrate';
import { hashPassword } from '../auth/password';
import { computeQuotePrice, convertQuotation } from '../services/bookings';
import type { AuthedUser } from '../auth/types';

function dateIn(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to seed in production.');
    process.exit(1);
  }
  await runMigrations();
  await query(`TRUNCATE TABLE
    payments, vouchers, booking_services, travellers, bookings, quotations,
    departures, itinerary_days, packages, suppliers, destinations,
    audit_events, idempotency_keys, users, organizations
    RESTART IDENTITY CASCADE`);

  const org = (await query(
    `INSERT INTO organizations (name, currency) VALUES ('Wanderlust Travels', 'USD') RETURNING *`,
  )).rows[0];

  const makeUser = async (email: string, password: string, role: string, name: string) => {
    const { rows } = await query(
      `INSERT INTO users (org_id, email, password_hash, role, display_name) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [role === 'admin' || role === 'traveller' ? null : org.id, email, await hashPassword(password), role, name],
    );
    return rows[0];
  };

  await makeUser('admin@travel.local', 'Admin@12345', 'admin', 'Platform Admin');
  const owner = await makeUser('owner@wanderlust.local', 'Owner@12345', 'agency_owner', 'Wanda Owner');
  const consultant = await makeUser('consultant@wanderlust.local', 'Consult@123', 'consultant', 'Cleo Consultant');
  const ops = await makeUser('ops@wanderlust.local', 'Ops@123456', 'operations', 'Omar Operations');
  await makeUser('finance@wanderlust.local', 'Finance@123', 'finance', 'Faye Finance');
  await makeUser('guide@wanderlust.local', 'Guide@12345', 'guide', 'Gus Guide');
  await makeUser('traveller@example.com', 'Traveller@123', 'traveller', 'Tina Traveller');

  const destination = async (name: string, country: string, image: string) => {
    const { rows } = await query(
      `INSERT INTO destinations (org_id, name, country, image_url) VALUES ($1, $2, $3, $4) RETURNING *`,
      [org.id, name, country, image],
    );
    return rows[0];
  };
  const kerala = await destination('Kerala', 'India', 'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=1200');
  const rajasthan = await destination('Rajasthan', 'India', 'https://images.unsplash.com/photo-1477587458883-47145ed94245?w=1200');
  const himalaya = await destination('Himalayas', 'Nepal', 'https://images.unsplash.com/photo-1544735716-392fe2489ffa?w=1200');

  const supplier = async (name: string, type: string, email: string) => {
    const { rows } = await query(
      `INSERT INTO suppliers (org_id, name, type, contact_name, contact_email) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [org.id, name, type, `${name} Desk`, email],
    );
    return rows[0];
  };
  const hotel = await supplier('Backwaters Resort', 'hotel', 'reservations@backwaters.example');
  const transfer = await supplier('Kerala Cabs', 'transport', 'bookings@keralacabs.example');
  await supplier('Spice Garden Tours', 'activity', 'hello@spicegarden.example');
  await supplier('Himalayan Treks & Tours', 'activity', 'treks@himalayan.example');

  const makePackage = async (
    dest: string, title: string, duration: number, basePrice: number, image: string, days: Array<[number, string, string, string]>,
  ) => {
    const { rows } = await query(
      `INSERT INTO packages (org_id, destination_id, title, description, duration_days, base_price_minor, currency, status,
         inclusions, exclusions, image_url)
       VALUES ($1,$2,$3,$4,$5,$6,'USD','published',$7,$8,$9) RETURNING *`,
      [org.id, dest, title, `${title} — a guided tour designed by Wanderlust Travels.`,
       duration, basePrice, ['Accommodation', 'Daily breakfast', 'Guided activities', 'Airport transfers'],
       ['Flights', 'Personal expenses', 'Travel insurance'], image],
    );
    for (const [day, title, activity, location] of days) {
      await query(
        `INSERT INTO itinerary_days (package_id, day_number, title, activity, location, meal_plan, accommodation, notes)
         VALUES ($1,$2,$3,$4,$5,'Breakfast','Hotel','')`,
        [rows[0].id, day, title, activity, location],
      );
    }
    return rows[0];
  };

  const keralaPkg = await makePackage(kerala.id, 'Kerala Backwaters Escape', 5, 145000,
    'https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=1200',
    [[1, 'Arrive in Kochi', 'Airport pickup and heritage walk', 'Kochi'],
     [2, 'Backwaters cruise', 'Houseboat day on Alleppey backwaters', 'Alleppey'],
     [3, 'Spice gardens', 'Guided spice garden and Ayurveda demo', 'Thekkady'],
     [4, 'Beach day', 'Free beach time and sunset cruise', 'Kovalam'],
     [5, 'Departure', 'Breakfast and airport transfer', 'Kochi']]);

  await makePackage(rajasthan.id, 'Rajasthan Heritage Trail', 6, 165000,
    'https://images.unsplash.com/photo-1477587458883-47145ed94245?w=1200',
    [[1, 'Arrive in Jaipur', 'City palace and bazaar walk', 'Jaipur'],
     [2, 'Amber Fort', 'Elephant-free fort visit and water palace', 'Amber'],
     [3, 'Desert camp', 'Camel safari and folk dinner', 'Pushkar'],
     [4, 'Udaipur lakes', 'Boat ride and palace gardens', 'Udaipur'],
     [5, 'Old city', 'Street food tour and craft markets', 'Udaipur'],
     [6, 'Departure', 'Breakfast and airport transfer', 'Udaipur']]);

  const himalayaPkg = await makePackage(himalaya.id, 'Himalayan Panorama Trek', 7, 210000,
    'https://images.unsplash.com/photo-1544735716-392fe2489ffa?w=1200',
    [[1, 'Arrive in Kathmandu', 'Hotel check-in and briefing', 'Kathmandu'],
     [2, 'Drive to Pokhara', 'Scenic drive via Prithvi highway', 'Pokhara'],
     [3, 'Trek day 1', 'Acclimatisation hike to village trail', 'Ghandruk'],
     [4, 'Trek day 2', 'Rhododendron forest to high camp', 'High Camp'],
     [5, 'Summit viewpoint', 'Sunrise viewpoint and descent', 'Ghandruk'],
     [6, 'Return to Pokhara', 'Hot springs and lakeside dinner', 'Pokhara'],
     [7, 'Departure', 'Airport transfer', 'Kathmandu']]);

  const makeDeparture = async (pkg: string, startIn: number, capacity: number, price: number) => {
    const { rows } = await query(
      `INSERT INTO departures (package_id, org_id, departure_date, return_date, capacity_seats, min_group_size, cutoff_at, base_price_minor)
       VALUES ($1,$2,$3,$4,$5,2,$6,$7) RETURNING *`,
      [pkg, org.id, dateIn(startIn), dateIn(startIn + 4), capacity, new Date(Date.now() + 14 * 86_400_000).toISOString(), price],
    );
    return rows[0];
  };
  const keralaDep = await makeDeparture(keralaPkg.id, 30, 12, 145000);
  await makeDeparture(himalayaPkg.id, 45, 10, 210000);

  // A fully-worked example: sent + accepted quotation converted to a booking
  // with travellers, a confirmed hotel service and a deposit payment.
  const { breakdown } = await computeQuotePrice({
    package_id: keralaPkg.id, departure_id: keralaDep.id, org_id: org.id,
    travellers: 3, addons: [{ name: 'Airport transfer', unit_price_minor: 2500, quantity: 1 }],
    markup_pct: 10, discount_pct: 5, tax_pct: 8,
  });
  const { rows: quoteRows } = await query(
    `INSERT INTO quotations (org_id, package_id, departure_id, customer_name, customer_email, travellers, adults, children,
       rooms, addons, markup_pct, discount_pct, tax_pct, price_snapshot, valid_until, created_by, status, accepted_at)
     VALUES ($1,$2,$3,'Tina Traveller','traveller@example.com',3,2,1,2,$4,10,5,8,$5,$6,$7,'accepted', now()) RETURNING *`,
    [org.id, keralaPkg.id, keralaDep.id, JSON.stringify([{ name: 'Airport transfer', unit_price_minor: 2500, quantity: 1 }]),
     JSON.stringify(breakdown), dateIn(21), consultant.id],
  );
  const consultantUser: AuthedUser = {
    id: consultant.id, org_id: consultant.org_id, email: consultant.email,
    role: 'consultant', display_name: consultant.display_name,
  };
  const { booking } = await convertQuotation(consultantUser, quoteRows[0].id);

  for (const [name, email, phone] of [
    ['Tina Traveller', 'traveller@example.com', '+1 555 0101'],
    ['Tom Traveller', 'tom@example.com', '+1 555 0102'],
    ['Tilly Traveller', 'tilly@example.com', '+1 555 0103'],
  ] as const) {
    await query(
      `INSERT INTO travellers (booking_id, full_name, email, phone, emergency_contact_name, emergency_contact_phone)
       VALUES ($1, $2, $3, $4, 'Emergency Contact', '+1 555 0199')`,
      [booking.id, name, email, phone],
    );
  }

  await withTransaction(async (client) => {
    const { rows: svc } = await client.query(
      `INSERT INTO booking_services (booking_id, departure_id, service_type, supplier_id, description, service_date,
         quantity, unit_cost_minor, total_cost_minor, status, supplier_reference, confirmed_at)
       VALUES ($1, $2, 'hotel', $3, 'Backwaters Resort — 2 rooms, 5 nights', $4, 2, 90000, 180000,
               'confirmed', 'BR-2026-4417', now()) RETURNING *`,
      [booking.id, keralaDep.id, hotel.id, dateIn(30)],
    );
    await client.query(
      `INSERT INTO booking_services (booking_id, departure_id, service_type, supplier_id, description, service_date,
         quantity, unit_cost_minor, total_cost_minor, status)
       VALUES ($1, $2, 'transport', $3, 'Airport pickup and drop', $4, 1, 2500, 2500, 'requested')`,
      [booking.id, keralaDep.id, transfer.id, dateIn(30)],
    );
    void svc;
    await client.query(
      `INSERT INTO payments (booking_id, kind, amount_minor, method, recorded_by, note)
       VALUES ($1, 'deposit', $2, 'card', $3, 'Deposit paid against proposal')`,
      [booking.id, breakdown.deposit_minor, ops.id],
    );
  });

  console.log(`Seed complete. Org: ${org.name} (${org.id})`);
  console.log(`Demo booking: ${booking.reference} — ${booking.id}`);
  console.log('Log in as owner@wanderlust.local / Owner@12345');
}

main()
  .then(() => pool.end())
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
