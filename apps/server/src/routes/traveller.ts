import { Router } from 'express';
import { query } from '../db/pool';
import { requireAuth, requireRole } from '../auth/session';
import { notFound } from '../http/errors';

export const travellerRouter = Router();

/** Traveller portal: only the caller's own bookings (matched by email).
 *  Passport numbers are returned for their own records only. */

travellerRouter.get('/me/bookings', requireAuth, requireRole('traveller'), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT b.*, d.departure_date, d.return_date, p.title AS package_title
       FROM bookings b
       JOIN departures d ON d.id = b.departure_id
       JOIN packages p ON p.id = d.package_id
       WHERE b.customer_email = $1 ORDER BY d.departure_date`,
      [req.user!.email],
    );
    res.json({ bookings: rows });
  } catch (err) { next(err); }
});

travellerRouter.get('/me/bookings/:id', requireAuth, requireRole('traveller'), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT b.*, d.departure_date, d.return_date, p.title AS package_title, p.duration_days
       FROM bookings b
       JOIN departures d ON d.id = b.departure_id
       JOIN packages p ON p.id = d.package_id
       WHERE b.id = $1 AND b.customer_email = $2`,
      [req.params.id, req.user!.email],
    );
    if (!rows[0]) throw notFound('Booking not found');
    const booking = rows[0];
    const travellers = await query('SELECT * FROM travellers WHERE booking_id = $1 ORDER BY created_at', [booking.id]);
    const payments = await query<{ amount_minor: number }>(
      'SELECT * FROM payments WHERE booking_id = $1 AND status = \'recorded\' ORDER BY recorded_at DESC', [booking.id]);
    // Itinerary lives on the package; fetch it via the departure's package.
    const { rows: packageRows } = await query('SELECT package_id FROM departures WHERE id = $1', [booking.departure_id]);
    const { rows: dayRows } = packageRows[0]
      ? await query('SELECT * FROM itinerary_days WHERE package_id = $1 ORDER BY day_number', [packageRows[0].package_id])
      : { rows: [] };
    const { rows: voucherRows } = await query(
      `SELECT v.*, s.description, s.service_type, s.service_date, s.supplier_reference
       FROM vouchers v JOIN booking_services s ON s.id = v.service_id
       WHERE v.booking_id = $1 AND v.status = 'issued' ORDER BY v.issued_at DESC`,
      [booking.id],
    );
    const paid = payments.rows.reduce((sum: number, p: { amount_minor: number }) => sum + p.amount_minor, 0);
    res.json({
      booking,
      days: dayRows,
      travellers: travellers.rows,
      payments: payments.rows,
      vouchers: voucherRows,
      payment_summary: { total_minor: booking.price_snapshot.total_minor, paid_minor: paid, outstanding_minor: booking.price_snapshot.total_minor - paid },
    });
  } catch (err) { next(err); }
});
