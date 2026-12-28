import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool';
import { parseBody } from '../http/validate';
import { requireAuth, requireRole } from '../auth/session';
import { assertOrgAccess } from '../auth/scoped';
import { audit } from '../db/audit';
import { notFound } from '../http/errors';

export const catalogueRouter = Router();

const destinationSchema = z.object({
  name: z.string().min(1).max(120),
  country: z.string().min(1).max(120),
  image_url: z.string().url().optional().nullable(),
});

const supplierSchema = z.object({
  name: z.string().min(1).max(160),
  type: z.enum(['hotel', 'transport', 'activity', 'guide', 'other']).default('other'),
  contact_name: z.string().max(120).optional().nullable(),
  contact_email: z.string().email().optional().nullable(),
  contact_phone: z.string().max(40).optional().nullable(),
});

// --- Destinations -----------------------------------------------------------

catalogueRouter.get('/destinations', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      req.user!.role === 'admin'
        ? 'SELECT * FROM destinations ORDER BY name'
        : 'SELECT * FROM destinations WHERE org_id = $1 ORDER BY name',
      req.user!.role === 'admin' ? [] : [req.user!.org_id],
    );
    res.json({ destinations: rows });
  } catch (err) { next(err); }
});

catalogueRouter.post('/destinations', requireAuth, requireRole('admin', 'agency_owner'), async (req, res, next) => {
  try {
    if (!req.user!.org_id) throw notFound('User has no organisation');
    const body = parseBody(destinationSchema, req.body);
    const { rows } = await query(
      'INSERT INTO destinations (org_id, name, country, image_url) VALUES ($1, $2, $3, $4) RETURNING *',
      [req.user!.org_id, body.name, body.country, body.image_url ?? null],
    );
    res.status(201).json({ destination: rows[0] });
  } catch (err) { next(err); }
});

// --- Suppliers --------------------------------------------------------------

catalogueRouter.get('/suppliers', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      req.user!.role === 'admin'
        ? 'SELECT * FROM suppliers ORDER BY name'
        : 'SELECT * FROM suppliers WHERE org_id = $1 ORDER BY name',
      req.user!.role === 'admin' ? [] : [req.user!.org_id],
    );
    res.json({ suppliers: rows });
  } catch (err) { next(err); }
});

catalogueRouter.post('/suppliers', requireAuth, requireRole('admin', 'agency_owner'), async (req, res, next) => {
  try {
    if (!req.user!.org_id) throw notFound('User has no organisation');
    const body = parseBody(supplierSchema, req.body);
    const { rows } = await withTransaction(async (client) => {
      const inserted = await client.query(
        `INSERT INTO suppliers (org_id, name, type, contact_name, contact_email, contact_phone)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [req.user!.org_id, body.name, body.type, body.contact_name ?? null, body.contact_email ?? null, body.contact_phone ?? null],
      );
      await audit(client, req.user!, 'supplier', inserted.rows[0].id, 'supplier.created', { name: body.name, type: body.type });
      return inserted.rows;
    });
    res.status(201).json({ supplier: rows[0] });
  } catch (err) { next(err); }
});

catalogueRouter.patch('/suppliers/:id', requireAuth, requireRole('admin', 'agency_owner'), async (req, res, next) => {
  try {
    const body = parseBody(supplierSchema.partial(), req.body);
    const { rows } = await query('SELECT * FROM suppliers WHERE id = $1', [req.params.id]);
    if (!rows[0]) throw notFound();
    assertOrgAccess(req.user!, rows[0].org_id);
    const fields = Object.keys(body) as (keyof typeof body)[];
    if (!fields.length) return res.json({ supplier: rows[0] });
    const set = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
    const updated = await query(`UPDATE suppliers SET ${set} WHERE id = $1 RETURNING *`, [req.params.id, ...fields.map((f) => body[f] ?? null)]);
    res.json({ supplier: updated.rows[0] });
  } catch (err) { next(err); }
});
