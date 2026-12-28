import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool';
import { parseBody } from '../http/validate';
import { requireAuth, requireRole } from '../auth/session';
import { assertOrgAccess } from '../auth/scoped';
import { audit } from '../db/audit';
import { conflict, notFound, unprocessable } from '../http/errors';
import { computeQuotePrice, convertQuotation } from '../services/bookings';

export const quotationsRouter = Router();

const addonSchema = z.object({
  name: z.string().min(1).max(120),
  unit_price_minor: z.number().int().min(0),
  quantity: z.number().int().positive(),
});

const quotationSchema = z.object({
  package_id: z.string().uuid(),
  departure_id: z.string().uuid().nullable().optional(),
  customer_name: z.string().min(1).max(160),
  customer_email: z.string().email(),
  travellers: z.number().int().positive(),
  adults: z.number().int().min(0),
  children: z.number().int().min(0),
  rooms: z.number().int().positive(),
  addons: z.array(addonSchema).default([]),
  markup_pct: z.number().min(0).max(100).default(0),
  discount_pct: z.number().min(0).max(100).default(0),
  tax_pct: z.number().min(0).max(100).default(0),
  valid_until: z.string().date().optional(),
}).refine((v) => v.adults + v.children === v.travellers, { message: 'adults + children must equal travellers' });

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Lazily expire a sent quotation whose validity has passed. */
async function expireIfStale(q: Record<string, any>): Promise<void> {
  if (q.status === 'sent' && q.valid_until && q.valid_until < todayUtc()) {
    await query(`UPDATE quotations SET status = 'expired' WHERE id = $1 AND status = 'sent'`, [q.id]);
  }
}

quotationsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      req.user!.role === 'admin'
        ? 'SELECT * FROM quotations ORDER BY created_at DESC LIMIT 200'
        : 'SELECT * FROM quotations WHERE org_id = $1 ORDER BY created_at DESC LIMIT 200',
      req.user!.role === 'admin' ? [] : [req.user!.org_id],
    );
    res.json({ quotations: rows });
  } catch (err) { next(err); }
});

quotationsRouter.post('/', requireAuth, requireRole('admin', 'agency_owner', 'consultant'), async (req, res, next) => {
  try {
    if (!req.user!.org_id) throw notFound('User has no organisation');
    const body = parseBody(quotationSchema, req.body);
    const { breakdown } = await computeQuotePrice({ ...body, departure_id: body.departure_id ?? null, org_id: req.user!.org_id });
    const quotation = await withTransaction(async (client) => {
      const inserted = await client.query(
        `INSERT INTO quotations (org_id, package_id, departure_id, customer_name, customer_email, travellers, adults, children,
         rooms, addons, markup_pct, discount_pct, tax_pct, price_snapshot, valid_until, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
        [req.user!.org_id, body.package_id, body.departure_id ?? null, body.customer_name, body.customer_email,
         body.travellers, body.adults, body.children, body.rooms, JSON.stringify(body.addons),
         body.markup_pct, body.discount_pct, body.tax_pct, JSON.stringify(breakdown), body.valid_until ?? null, req.user!.id],
      );
      await audit(client, req.user!, 'quotation', inserted.rows[0].id, 'quotation.created', { total_minor: breakdown.total_minor });
      return inserted.rows[0];
    });
    res.status(201).json({ quotation });
  } catch (err) { next(err); }
});

quotationsRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM quotations WHERE id = $1', [req.params.id]);
    if (!rows[0]) throw notFound('Quotation not found');
    assertOrgAccess(req.user!, rows[0].org_id);
    await expireIfStale(rows[0]);
    const { rows: fresh } = await query('SELECT * FROM quotations WHERE id = $1', [req.params.id]);
    res.json({ quotation: fresh[0] });
  } catch (err) { next(err); }
});

quotationsRouter.post('/:id/send', requireAuth, requireRole('admin', 'agency_owner', 'consultant'), async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM quotations WHERE id = $1', [req.params.id]);
    if (!rows[0]) throw notFound('Quotation not found');
    assertOrgAccess(req.user!, rows[0].org_id);
    if (rows[0].status !== 'draft') throw conflict(`Only draft quotations can be sent (status: ${rows[0].status})`);
    const { rows: updated } = await query(`UPDATE quotations SET status = 'sent' WHERE id = $1 RETURNING *`, [req.params.id]);
    res.json({ quotation: updated[0] });
  } catch (err) { next(err); }
});

/** Customer-side accept: only the traveller whose email matches the quote. */
quotationsRouter.post('/:id/accept', requireAuth, requireRole('traveller'), async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM quotations WHERE id = $1', [req.params.id]);
    const q = rows[0];
    if (!q || q.customer_email.toLowerCase() !== req.user!.email.toLowerCase()) throw notFound('Quotation not found');
    await expireIfStale(q);
    const { rows: fresh } = await query('SELECT * FROM quotations WHERE id = $1', [q.id]);
    if (fresh[0].status !== 'sent') throw conflict(`Quotation cannot be accepted (status: ${fresh[0].status})`);
    if (fresh[0].valid_until && fresh[0].valid_until < todayUtc()) throw conflict('Quotation has expired');
    const { rows: updated } = await query(
      `UPDATE quotations SET status = 'accepted', accepted_at = now() WHERE id = $1 AND status = 'sent' RETURNING *`, [q.id]);
    if (!updated[0]) throw conflict('Quotation was already actioned');
    res.json({ quotation: updated[0] });
  } catch (err) { next(err); }
});

quotationsRouter.post('/:id/reject', requireAuth, requireRole('traveller'), async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM quotations WHERE id = $1', [req.params.id]);
    const q = rows[0];
    if (!q || q.customer_email.toLowerCase() !== req.user!.email.toLowerCase()) throw notFound('Quotation not found');
    if (q.status !== 'sent') throw conflict(`Quotation cannot be rejected (status: ${q.status})`);
    const { rows: updated } = await query(`UPDATE quotations SET status = 'rejected' WHERE id = $1 RETURNING *`, [q.id]);
    res.json({ quotation: updated[0] });
  } catch (err) { next(err); }
});

quotationsRouter.post('/:id/convert', requireAuth, requireRole('admin', 'agency_owner', 'consultant'), async (req, res, next) => {
  try {
    const headerKey = req.headers['idempotency-key']?.toString();
    const bodyKey = typeof req.body?.idempotency_key === 'string' ? req.body.idempotency_key : undefined;
    const result = await convertQuotation(req.user!, req.params.id, headerKey ?? bodyKey);
    res.status(result.replayed ? 200 : 201).json({ booking: result.booking, replayed: result.replayed });
  } catch (err) { next(err); }
});
