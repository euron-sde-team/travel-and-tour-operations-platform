import { Router } from 'express';
import { query, withTransaction } from '../db/pool';
import { requireAuth, requireRole } from '../auth/session';
import { assertOrgAccess } from '../auth/scoped';
import { audit } from '../db/audit';
import { conflict, notFound } from '../http/errors';

export const operationsRouter = Router();

async function loadDeparture(id: string, user: { role: string; org_id: string | null }) {
  const { rows } = await query('SELECT * FROM departures WHERE id = $1', [id]);
  if (!rows[0]) throw notFound('Departure not found');
  assertOrgAccess(user as never, rows[0].org_id);
  return rows[0];
}

/** Manifest: all travellers on active bookings for a departure. Guides see
 *  names and contacts but not passport numbers. */
operationsRouter.get('/departures/:id/manifest', requireAuth, requireRole('admin', 'agency_owner', 'operations', 'guide'), async (req, res, next) => {
  try {
    const dep = await loadDeparture(req.params.id, req.user!);
    const { rows } = await query(
      `SELECT b.id AS booking_id, b.reference, b.customer_name, t.full_name, t.email, t.phone,
              t.emergency_contact_name, t.emergency_contact_phone, t.passport_number
       FROM bookings b JOIN travellers t ON t.booking_id = b.id
       WHERE b.departure_id = $1 AND b.status IN ('confirmed', 'in_progress')
       ORDER BY b.reference, t.full_name`,
      [dep.id],
    );
    const manifest = req.user!.role === 'guide'
      ? rows.map(({ passport_number: _p, ...rest }) => rest)
      : rows;
    res.json({ departure: dep, manifest });
  } catch (err) { next(err); }
});

/** Rooming list: travellers grouped by booking (rooms are counted, not assigned per person). */
operationsRouter.get('/departures/:id/rooming', requireAuth, requireRole('admin', 'agency_owner', 'operations'), async (req, res, next) => {
  try {
    const dep = await loadDeparture(req.params.id, req.user!);
    const { rows } = await query(
      `SELECT b.id, b.reference, b.customer_name, b.rooms, b.travellers,
              COALESCE(array_agg(t.full_name ORDER BY t.full_name) FILTER (WHERE t.id IS NOT NULL), '{}'::text[]) AS traveller_names
       FROM bookings b LEFT JOIN travellers t ON t.booking_id = b.id
       WHERE b.departure_id = $1 AND b.status IN ('confirmed', 'in_progress')
       GROUP BY b.id ORDER BY b.reference`,
      [dep.id],
    );
    res.json({ departure: dep, rooming: rows });
  } catch (err) { next(err); }
});

/** Issue vouchers for confirmed services of a booking. Idempotent: existing
 *  vouchers for a service are returned instead of duplicated. */
operationsRouter.post('/bookings/:id/vouchers', requireAuth, requireRole('admin', 'agency_owner', 'operations'), async (req, res, next) => {
  try {
    const { rows: bookingRows } = await query('SELECT * FROM bookings WHERE id = $1', [req.params.id]);
    if (!bookingRows[0]) throw notFound('Booking not found');
    assertOrgAccess(req.user!, bookingRows[0].org_id);
    const vouchers = await withTransaction(async (client) => {
      const { rows: services } = await client.query(
        `SELECT * FROM booking_services WHERE booking_id = $1 AND status = 'confirmed' ORDER BY service_date NULLS LAST, created_at`, [req.params.id]);
      if (!services.length) throw conflict('No confirmed services to issue vouchers for');
      const issued: unknown[] = [];
      for (const svc of services) {
        const { rows: existing } = await client.query(
          `SELECT * FROM vouchers WHERE service_id = $1 AND status = 'issued'`, [svc.id]);
        if (existing[0]) { issued.push(existing[0]); continue; }
        const code = `VCH-${svc.id.slice(0, 8).toUpperCase()}-${String(issued.length + 1).padStart(2, '0')}`;
        const { rows } = await client.query(
          `INSERT INTO vouchers (booking_id, service_id, voucher_code, issued_by) VALUES ($1, $2, $3, $4) RETURNING *`,
          [req.params.id, svc.id, code, req.user!.id]);
        issued.push(rows[0]);
      }
      await audit(client, req.user!, 'booking', req.params.id, 'vouchers.issued', { count: issued.length });
      return issued;
    });
    res.status(201).json({ vouchers });
  } catch (err) { next(err); }
});

operationsRouter.get('/bookings/:id/vouchers', requireAuth, async (req, res, next) => {
  try {
    const { rows: bookingRows } = await query('SELECT * FROM bookings WHERE id = $1', [req.params.id]);
    if (!bookingRows[0]) throw notFound('Booking not found');
    if (req.user!.role === 'traveller') {
      if (req.user!.email.toLowerCase() !== bookingRows[0].customer_email.toLowerCase()) throw notFound('Booking not found');
    } else {
      assertOrgAccess(req.user!, bookingRows[0].org_id);
    }
    const { rows } = await query(
      `SELECT v.*, s.description, s.service_type, s.supplier_reference, s.service_date
       FROM vouchers v JOIN booking_services s ON s.id = v.service_id WHERE v.booking_id = $1 ORDER BY v.issued_at DESC`,
      [req.params.id]);
    res.json({ vouchers: rows });
  } catch (err) { next(err); }
});

/** Supplier allocation board for a departure. */
operationsRouter.get('/departures/:id/supplier-board', requireAuth, requireRole('admin', 'agency_owner', 'operations', 'finance'), async (req, res, next) => {
  try {
    const dep = await loadDeparture(req.params.id, req.user!);
    const { rows } = await query(
      `SELECT s.*, sup.name AS supplier_name, sup.contact_email, b.reference AS booking_reference
       FROM booking_services s
       LEFT JOIN suppliers sup ON sup.id = s.supplier_id
       JOIN bookings b ON b.id = s.booking_id
       WHERE s.departure_id = $1 AND b.status IN ('confirmed', 'in_progress')
       ORDER BY s.service_date NULLS LAST, s.status, s.created_at`,
      [dep.id]);
    res.json({ departure: dep, services: rows });
  } catch (err) { next(err); }
});
