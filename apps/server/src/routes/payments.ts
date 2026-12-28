import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool';
import { parseBody } from '../http/validate';
import { requireAuth, requireRole } from '../auth/session';
import { audit } from '../db/audit';
import { conflict, notFound, unprocessable } from '../http/errors';
import { loadBookingForUser } from '../services/bookings';
import { clientQueryable, poolQueryable, type Queryable } from '../db/queryable';

export const paymentsRouter = Router();

const paymentSchema = z.object({
  booking_id: z.string().uuid(),
  kind: z.enum(['deposit', 'instalment', 'balance']),
  amount_minor: z.number().int().positive(),
  method: z.string().max(40).default('cash'),
  note: z.string().max(300).default(''),
});

async function totals(client: Queryable, bookingId: string) {
  const { rows } = await client.query<{ paid: string; refunded: string }>(
    `SELECT COALESCE(SUM(CASE WHEN kind <> 'refund' THEN amount_minor ELSE 0 END), 0)::bigint AS paid,
            COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount_minor ELSE 0 END), 0)::bigint AS refunded
     FROM payments WHERE booking_id = $1 AND status = 'recorded'`,
    [bookingId],
  );
  return { paid: Number(rows[0].paid), refunded: Number(rows[0].refunded) };
}

/** Record a payment. Overpayment beyond the agreed total is refused. */
paymentsRouter.post('/', requireAuth, requireRole('admin', 'agency_owner', 'finance'), async (req, res, next) => {
  try {
    const body = parseBody(paymentSchema, req.body);
    const booking = await loadBookingForUser(poolQueryable, body.booking_id, req.user!);
    if (booking.status === 'cancelled') throw conflict('Cannot record payments on a cancelled booking');
    const inserted = await withTransaction(async (client) => {
      const { rows: fresh } = await client.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [body.booking_id]);
      const { paid } = await totals(clientQueryable(client), body.booking_id);
      const total = fresh[0].price_snapshot.total_minor;
      if (paid + body.amount_minor > total) {
        throw unprocessable(`Payment of ${body.amount_minor} would exceed the agreed total ${total} (already paid ${paid})`);
      }
      const { rows } = await client.query(
        `INSERT INTO payments (booking_id, kind, amount_minor, method, status, recorded_by, note)
         VALUES ($1, $2, $3, $4, 'recorded', $5, $6) RETURNING *`,
        [body.booking_id, body.kind, body.amount_minor, body.method, req.user!.id, body.note],
      );
      await audit(client, req.user!, 'payment', rows[0].id, 'payment.recorded', { kind: body.kind, amount_minor: body.amount_minor });
      return rows[0];
    });
    res.status(201).json({ payment: inserted });
  } catch (err) { next(err); }
});

/** Void a recorded payment (restores outstanding balance). Finance only. */
paymentsRouter.post('/:id/void', requireAuth, requireRole('admin', 'agency_owner', 'finance'), async (req, res, next) => {
  try {
    const { rows } = await query(
      'SELECT p.*, b.org_id FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE p.id = $1', [req.params.id]);
    if (!rows[0]) throw notFound('Payment not found');
    if (rows[0].org_id !== req.user!.org_id && req.user!.role !== 'admin') throw notFound('Payment not found');
    if (rows[0].status !== 'recorded') throw conflict('Only recorded payments can be voided');
    if (rows[0].kind === 'refund') throw conflict('Refunds cannot be voided');
    const { rows: updated } = await query(`UPDATE payments SET status = 'voided' WHERE id = $1 RETURNING *`, [req.params.id]);
    res.json({ payment: updated[0] });
  } catch (err) { next(err); }
});

paymentsRouter.get('/by-booking/:bookingId', requireAuth, async (req, res, next) => {
  try {
    const booking = await loadBookingForUser(poolQueryable, req.params.bookingId, req.user!);
    const { rows } = await query('SELECT * FROM payments WHERE booking_id = $1 ORDER BY recorded_at DESC', [booking.id]);
    const { paid, refunded } = await totals(poolQueryable, booking.id);
    res.json({
      payments: rows,
      summary: { total_minor: booking.price_snapshot.total_minor, paid_minor: paid, refunded_minor: refunded, outstanding_minor: booking.price_snapshot.total_minor - paid },
    });
  } catch (err) { next(err); }
});
