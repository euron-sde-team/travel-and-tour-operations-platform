import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool';
import { parseBody } from '../http/validate';
import { requireAuth, requireRole } from '../auth/session';
import { assertOrgAccess } from '../auth/scoped';
import { audit } from '../db/audit';
import { conflict, notFound } from '../http/errors';

export const servicesRouter = Router();

const serviceSchema = z.object({
  booking_id: z.string().uuid(),
  service_type: z.enum(['hotel', 'transport', 'activity', 'guide']),
  supplier_id: z.string().uuid().optional().nullable(),
  description: z.string().min(1).max(300),
  service_date: z.string().date().optional().nullable(),
  quantity: z.number().int().positive().default(1),
  unit_cost_minor: z.number().int().min(0).default(0),
});

async function loadBookingOrg(bookingId: string) {
  const { rows } = await query('SELECT org_id FROM bookings WHERE id = $1', [bookingId]);
  if (!rows[0]) throw notFound('Booking not found');
  return rows[0].org_id as string;
}

/** Create a supplier service request. Status is independent of the booking. */
servicesRouter.post('/', requireAuth, requireRole('admin', 'agency_owner', 'operations'), async (req, res, next) => {
  try {
    const body = parseBody(serviceSchema, req.body);
    assertOrgAccess(req.user!, await loadBookingOrg(body.booking_id));
    if (body.supplier_id) {
      const { rows } = await query('SELECT id FROM suppliers WHERE id = $1 AND org_id = $2', [body.supplier_id, req.user!.org_id]);
      if (!rows[0]) throw notFound('Supplier not found');
    }
    const service = await withTransaction(async (client) => {
      const inserted = await client.query(
        `INSERT INTO booking_services (booking_id, departure_id, service_type, supplier_id, description, service_date, quantity, unit_cost_minor, total_cost_minor)
         SELECT $1, departure_id, $2, $3, $4, $5, $6, $7, $6::int * $7::int FROM bookings WHERE id = $1 RETURNING *`,
        [body.booking_id, body.service_type, body.supplier_id ?? null, body.description, body.service_date ?? null, body.quantity, body.unit_cost_minor],
      );
      if (!inserted.rows[0]) throw notFound('Booking not found');
      await audit(client, req.user!, 'booking_service', inserted.rows[0].id, 'service.requested', { type: body.service_type });
      return inserted.rows[0];
    });
    res.status(201).json({ service });
  } catch (err) { next(err); }
});

/** List supplier services for one booking (org-scoped). */
servicesRouter.get('/by-booking/:bookingId', requireAuth, async (req, res, next) => {
  try {
    assertOrgAccess(req.user!, await loadBookingOrg(req.params.bookingId));
    const { rows } = await query('SELECT * FROM booking_services WHERE booking_id = $1 ORDER BY created_at', [req.params.bookingId]);
    res.json({ services: rows });
  } catch (err) { next(err); }
});

servicesRouter.patch('/:id', requireAuth, requireRole('admin', 'agency_owner', 'operations'), async (req, res, next) => {
  try {
    const body = parseBody(z.object({
      status: z.enum(['requested', 'confirmed', 'unconfirmed', 'cancelled']).optional(),
      supplier_reference: z.string().max(80).optional().nullable(),
      unit_cost_minor: z.number().int().min(0).optional(),
      quantity: z.number().int().positive().optional(),
    }), req.body);
    const { rows } = await query('SELECT s.*, b.org_id FROM booking_services s JOIN bookings b ON b.id = s.booking_id WHERE s.id = $1', [req.params.id]);
    if (!rows[0]) throw notFound('Service not found');
    assertOrgAccess(req.user!, rows[0].org_id);
    const allowed: Record<string, string[]> = {
      requested: ['confirmed', 'unconfirmed', 'cancelled'],
      unconfirmed: ['confirmed', 'cancelled'],
      confirmed: ['cancelled'],
    };
    if (body.status && body.status !== rows[0].status && !(allowed[rows[0].status] ?? []).includes(body.status)) {
      throw conflict(`Cannot move service from ${rows[0].status} to ${body.status}`);
    }
    const setParts: string[] = [];
    const params: unknown[] = [];
    if (body.status) { params.push(body.status); setParts.push(`status = $${params.length}`); }
    if (body.supplier_reference !== undefined) { params.push(body.supplier_reference ?? null); setParts.push(`supplier_reference = $${params.length}`); }
    if (body.unit_cost_minor !== undefined) { params.push(body.unit_cost_minor); setParts.push(`unit_cost_minor = $${params.length}`); }
    if (body.quantity !== undefined) { params.push(body.quantity); setParts.push(`quantity = $${params.length}`); }
    if (body.status === 'confirmed') setParts.push('confirmed_at = now()');
    if (body.unit_cost_minor !== undefined || body.quantity !== undefined) {
      const q = body.quantity ?? rows[0].quantity;
      const u = body.unit_cost_minor ?? rows[0].unit_cost_minor;
      params.push(q * u); setParts.push(`total_cost_minor = $${params.length}`);
    }
    if (!setParts.length) return res.json({ service: rows[0] });
    params.push(req.params.id);
    const { rows: updated } = await query(`UPDATE booking_services SET ${setParts.join(', ')} WHERE id = $${params.length} RETURNING *`, params);
    await withTransaction(async (client) => {
      await audit(client, req.user!, 'booking_service', req.params.id, 'service.updated', body);
    });
    res.json({ service: updated[0] });
  } catch (err) { next(err); }
});
