import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool';
import { parseBody } from '../http/validate';
import { requireAuth, requireRole } from '../auth/session';
import { loadOwned } from '../auth/scoped';
import { poolQueryable, type Queryable } from '../db/queryable';
import { audit } from '../db/audit';
import { notFound, unprocessable, conflict } from '../http/errors';

export const departuresRouter = Router();

const departureSchema = z.object({
  package_id: z.string().uuid(),
  departure_date: z.string().date(),
  return_date: z.string().date(),
  capacity_seats: z.number().int().positive().max(10000),
  min_group_size: z.number().int().min(1).default(1),
  cutoff_at: z.string().datetime(),
  base_price_minor: z.number().int().min(0),
});

/**
 * Seats already consumed by active bookings (confirmed or in progress).
 * Cancelled bookings free their seats. Caller must hold the departure row
 * lock when this matters (convert/cancel do, inside a transaction).
 */
export async function seatsTaken(db: Queryable, departureId: string): Promise<number> {
  const { rows } = await db.query<{ taken: string }>(
    `SELECT COALESCE(SUM(travellers), 0)::bigint AS taken FROM bookings
     WHERE departure_id = $1 AND status IN ('confirmed', 'in_progress')`,
    [departureId],
  );
  return Number(rows[0].taken);
}

departuresRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      req.user!.role === 'admin'
        ? `SELECT d.*, p.title AS package_title,
                  COALESCE((SELECT SUM(travellers) FROM bookings
                             WHERE departure_id = d.id AND status IN ('confirmed', 'in_progress')), 0)::int AS seats_taken
           FROM departures d JOIN packages p ON p.id = d.package_id ORDER BY d.departure_date`
        : `SELECT d.*, p.title AS package_title,
                  COALESCE((SELECT SUM(travellers) FROM bookings
                             WHERE departure_id = d.id AND status IN ('confirmed', 'in_progress')), 0)::int AS seats_taken
           FROM departures d JOIN packages p ON p.id = d.package_id WHERE d.org_id = $1 ORDER BY d.departure_date`,
      req.user!.role === 'admin' ? [] : [req.user!.org_id],
    );
    const departures = rows.map((d: any) => ({ ...d, seats_remaining: d.capacity_seats - Number(d.seats_taken) }));
    res.json({ departures });
  } catch (err) { next(err); }
});

departuresRouter.post('/', requireAuth, requireRole('admin', 'agency_owner', 'operations'), async (req, res, next) => {
  try {
    if (!req.user!.org_id) throw notFound('User has no organisation');
    const body = parseBody(departureSchema, req.body);
    if (body.return_date < body.departure_date) throw unprocessable('return_date must be on or after departure_date');
    if (body.departure_date < new Date().toISOString().slice(0, 10)) throw unprocessable('departure_date must not be in the past');
    if (new Date(body.cutoff_at).getTime() <= Date.now()) throw unprocessable('cutoff_at must be in the future');
    const departure = await withTransaction(async (client) => {
      const pkg = await client.query('SELECT id FROM packages WHERE id = $1 AND org_id = $2', [body.package_id, req.user!.org_id]);
      if (!pkg.rows[0]) throw notFound('Package not found');
      const inserted = await client.query(
        `INSERT INTO departures (package_id, org_id, departure_date, return_date, capacity_seats, min_group_size, cutoff_at, base_price_minor)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [body.package_id, req.user!.org_id, body.departure_date, body.return_date, body.capacity_seats, body.min_group_size, body.cutoff_at, body.base_price_minor],
      );
      await audit(client, req.user!, 'departure', inserted.rows[0].id, 'departure.created', { departure_date: body.departure_date, capacity: body.capacity_seats });
      return inserted.rows[0];
    });
    res.status(201).json({ departure });
  } catch (err) { next(err); }
});

departuresRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const dep = await loadOwned<{ id: string; org_id: string; capacity_seats: number; departure_date: string; return_date: string }>(
      poolQueryable, 'SELECT * FROM departures WHERE id = $1', [req.params.id], req.user!,
    );
    const taken = await seatsTaken(poolQueryable, dep.id);
    res.json({ departure: { ...dep, seats_taken: taken, seats_available: dep.capacity_seats - taken } });
  } catch (err) { next(err); }
});

// euron: ignore-security loadOwned (departures.ts:82) compares req.user.org_id with the record and throws 404 for foreign orgs before any update
departuresRouter.patch('/:id', requireAuth, requireRole('admin', 'agency_owner', 'operations'), async (req, res, next) => {
  try {
    const body = parseBody(departureSchema.partial().omit({ package_id: true }), req.body);
    const dep = await loadOwned<{ id: string; org_id: string; departure_date: string; return_date: string; capacity_seats: number }>(
      poolQueryable, 'SELECT * FROM departures WHERE id = $1', [req.params.id], req.user!,
    );
    const newReturn = body.return_date ?? dep.return_date;
    const newDeparture = body.departure_date ?? dep.departure_date;
    if (newReturn < newDeparture) throw unprocessable('return_date must be on or after departure_date');
    if (body.departure_date !== undefined && body.departure_date < new Date().toISOString().slice(0, 10)) throw unprocessable('departure_date must not be in the past');
    if (body.cutoff_at !== undefined && new Date(body.cutoff_at).getTime() <= Date.now()) throw unprocessable('cutoff_at must be in the future');
    if (body.capacity_seats !== undefined) {
      const taken = await seatsTaken(poolQueryable, dep.id);
      if (body.capacity_seats < taken) throw conflict('Capacity cannot be reduced below seats already booked');
    }
    const fields = Object.keys(body) as (keyof typeof body)[];
    if (!fields.length) return res.json({ departure: dep });
    const set = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
    const { rows } = await query(`UPDATE departures SET ${set} WHERE id = $1 RETURNING *`, [dep.id, ...fields.map((f) => body[f])]);
    res.json({ departure: rows[0] });
  } catch (err) { next(err); }
});

// euron: ignore-security loadOwned (departures.ts:102) compares req.user.org_id with the record and throws 404 for foreign orgs before any update
departuresRouter.post('/:id/close', requireAuth, requireRole('admin', 'agency_owner', 'operations'), async (req, res, next) => {
  try {
    const dep = await loadOwned<{ id: string; org_id: string; status: string }>(
      poolQueryable, 'SELECT * FROM departures WHERE id = $1', [req.params.id], req.user!,
    );
    if (dep.status !== 'open') throw conflict(`Departure is already ${dep.status}`);
    const { rows } = await query(`UPDATE departures SET status = 'closed' WHERE id = $1 RETURNING *`, [dep.id]);
    res.json({ departure: rows[0] });
  } catch (err) { next(err); }
});
