import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool';
import { parseBody } from '../http/validate';
import { requireAuth, requireRole } from '../auth/session';
import { assertOrgAccess } from '../auth/scoped';
import { audit } from '../db/audit';
import { conflict, notFound, unprocessable } from '../http/errors';
import { cancellationOutcome } from '../domain/cancellation';
import { seatsTaken } from './departures';

export const bookingsRouter = Router();

const travellerSchema = z.object({
  full_name: z.string().min(1).max(160),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(40).optional().nullable(),
  date_of_birth: z.string().date().optional().nullable(),
  passport_number: z.string().max(40).optional().nullable(),
  emergency_contact_name: z.string().max(160).default(''),
  emergency_contact_phone: z.string().max(40).default(''),
});

async function loadScopedBooking(id: string, user: { role: string; org_id: string | null; email: string }) {
  const { rows } = await query('SELECT * FROM bookings WHERE id = $1', [id]);
  const booking = rows[0];
  if (!booking) throw notFound('Booking not found');
  if (user.role === 'traveller') {
    if (user.email.toLowerCase() !== booking.customer_email.toLowerCase()) throw notFound('Booking not found');
  } else {
    assertOrgAccess(user as never, booking.org_id);
  }
  return booking;
}

bookingsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      req.user!.role === 'admin'
        ? 'SELECT * FROM bookings ORDER BY created_at DESC LIMIT 200'
        : req.user!.role === 'traveller'
          ? 'SELECT * FROM bookings WHERE customer_email = $1 ORDER BY created_at DESC LIMIT 200'
          : 'SELECT * FROM bookings WHERE org_id = $1 ORDER BY created_at DESC LIMIT 200',
      req.user!.role === 'admin' ? [] : [req.user!.role === 'traveller' ? req.user!.email : req.user!.org_id],
    );
    res.json({ bookings: rows });
  } catch (err) { next(err); }
});

bookingsRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const booking = await loadScopedBooking(req.params.id, req.user!);
    const [travellers, services, payments] = await Promise.all([
      query('SELECT * FROM travellers WHERE booking_id = $1 ORDER BY created_at', [booking.id]),
      query('SELECT * FROM booking_services WHERE booking_id = $1 ORDER BY service_date NULLS LAST, created_at', [booking.id]),
      query('SELECT * FROM payments WHERE booking_id = $1 ORDER BY recorded_at DESC', [booking.id]),
    ]);
    res.json({ booking, travellers: travellers.rows, services: services.rows, payments: payments.rows });
  } catch (err) { next(err); }
});

bookingsRouter.post('/:id/travellers', requireAuth, requireRole('admin', 'agency_owner', 'consultant'), async (req, res, next) => {
  try {
    const booking = await loadScopedBooking(req.params.id, req.user!);
    if (booking.status === 'cancelled' || booking.status === 'completed') {
      throw conflict(`Cannot add travellers to a ${booking.status} booking`);
    }
    const body = parseBody(travellerSchema, req.body);
    const { rows: countRows } = await query('SELECT COUNT(*)::int AS n FROM travellers WHERE booking_id = $1', [booking.id]);
    if (countRows[0].n >= booking.travellers) {
      throw unprocessable(`Booking already has ${booking.travellers} traveller(s); remove one first`);
    }
    if (body.passport_number) {
      const { rows: dup } = await query(
        'SELECT 1 FROM travellers WHERE booking_id = $1 AND passport_number = $2 LIMIT 1', [booking.id, body.passport_number]);
      if (dup.length) throw conflict('Passport number already recorded for this booking');
    }
    const { rows } = await query(
      `INSERT INTO travellers (booking_id, full_name, email, phone, date_of_birth, passport_number, emergency_contact_name, emergency_contact_phone)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [booking.id, body.full_name, body.email ?? null, body.phone ?? null, body.date_of_birth ?? null,
       body.passport_number ?? null, body.emergency_contact_name, body.emergency_contact_phone],
    );
    res.status(201).json({ traveller: rows[0] });
  } catch (err) { next(err); }
});

bookingsRouter.patch('/:id/status', requireAuth, requireRole('admin', 'agency_owner', 'operations'), async (req, res, next) => {
  try {
    const body = parseBody(z.object({ status: z.enum(['in_progress', 'completed']) }), req.body);
    const booking = await loadScopedBooking(req.params.id, req.user!);
    const allowed: Record<string, string[]> = { confirmed: ['in_progress', 'cancelled'], in_progress: ['completed', 'cancelled'] };
    if (!(allowed[booking.status] ?? []).includes(body.status)) {
      throw conflict(`Cannot move booking from ${booking.status} to ${body.status}`);
    }
    const { rows } = await query(
      `UPDATE bookings SET status = $1, updated_at = now() WHERE id = $2 AND status = $3 RETURNING *`,
      [body.status, booking.id, booking.status]);
    if (!rows[0]) throw conflict('Booking status changed concurrently');
    res.json({ booking: rows[0] });
  } catch (err) { next(err); }
});

/** Cancel: fee from the policy snapshot, refund what was paid minus the fee. */
bookingsRouter.post('/:id/cancel', requireAuth, requireRole('admin', 'agency_owner', 'consultant'), async (req, res, next) => {
  try {
    const booking = await loadScopedBooking(req.params.id, req.user!);
    if (booking.status === 'cancelled' || booking.status === 'completed') {
      throw conflict(`Booking is already ${booking.status}`);
    }
    const result = await withTransaction(async (client) => {
      // Re-read under lock and re-check: prevents double-cancel races.
      const { rows: fresh } = await client.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [booking.id]);
      if (fresh[0].status === 'cancelled' || fresh[0].status === 'completed') {
        throw conflict(`Booking is already ${fresh[0].status}`);
      }
      const { rows: depRows } = await client.query('SELECT departure_date FROM departures WHERE id = $1', [booking.departure_id]);
      const { rows: payRows } = await client.query(
        `SELECT COALESCE(SUM(amount_minor), 0)::bigint AS paid FROM payments
         WHERE booking_id = $1 AND status = 'recorded' AND kind <> 'refund'`, [booking.id]);
      const paid = Number(payRows[0].paid);
      const policy = booking.cancellation_policy_snapshot as { cancellation_tiers: Array<{ min_days_before: number; fee_pct: number }> };
      const outcome = cancellationOutcome({
        total_minor: booking.price_snapshot.total_minor,
        paid_minor: paid,
        departure_date: depRows[0].departure_date,
        cancel_date: new Date().toISOString().slice(0, 10),
        tiers: policy.cancellation_tiers,
      });
      const { rows: updated } = await client.query(
        `UPDATE bookings SET status = 'cancelled', updated_at = now() WHERE id = $1 RETURNING *`, [booking.id]);
      if (outcome.refund_minor > 0) {
        await client.query(
          `INSERT INTO payments (booking_id, kind, amount_minor, method, status, recorded_by, note)
           VALUES ($1, 'refund', $2, 'refund', 'recorded', $3, $4)`,
          [booking.id, -outcome.refund_minor, req.user!.id, `Cancellation refund (fee ${outcome.fee_pct}% = ${outcome.fee_minor})`],
        );
      }
      await client.query(`UPDATE booking_services SET status = 'cancelled' WHERE booking_id = $1 AND status <> 'cancelled'`, [booking.id]);
      await audit(client, req.user!, 'booking', booking.id, 'booking.cancelled', { ...outcome });
      return { booking: updated[0], cancellation: outcome };
    });
    res.json(result);
  } catch (err) { next(err); }
});

export { seatsTaken };
