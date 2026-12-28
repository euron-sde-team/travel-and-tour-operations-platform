import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool';
import { parseBody } from '../http/validate';
import { requireAuth, requireRole } from '../auth/session';
import { assertOrgAccess, loadOwned } from '../auth/scoped';
import { poolQueryable } from '../db/queryable';
import { audit } from '../db/audit';
import { notFound, unprocessable } from '../http/errors';

export const packagesRouter = Router();

const itineraryDaySchema = z.object({
  day_number: z.number().int().positive(),
  title: z.string().min(1).max(160),
  activity: z.string().max(2000).default(''),
  location: z.string().max(200).default(''),
  meal_plan: z.string().max(120).default(''),
  accommodation: z.string().max(200).default(''),
  notes: z.string().max(2000).default(''),
});

const packageSchema = z.object({
  destination_id: z.string().uuid(),
  title: z.string().min(1).max(160),
  description: z.string().max(5000).default(''),
  duration_days: z.number().int().positive().max(60),
  base_price_minor: z.number().int().min(0),
  currency: z.string().length(3).default('USD'),
  status: z.enum(['draft', 'published', 'archived']).default('draft'),
  inclusions: z.array(z.string().max(200)).default([]),
  exclusions: z.array(z.string().max(200)).default([]),
  image_url: z.string().url().optional().nullable(),
});

const packageWithDaysSchema = packageSchema.extend({
  days: z.array(itineraryDaySchema).default([]),
});

/** Public catalogue: published packages only, no auth. */
packagesRouter.get('/public', async (req, res, next) => {
  try {
    const search = typeof req.query.q === 'string' ? req.query.q : '';
    const { rows } = await query(
      `SELECT p.*, d.name AS destination_name, d.country, d.image_url AS destination_image_url
       FROM packages p JOIN destinations d ON d.id = p.destination_id
       WHERE p.status = 'published'
         AND ($1 = '' OR p.title ILIKE '%' || $1 || '%' OR d.name ILIKE '%' || $1 || '%')
       ORDER BY p.created_at DESC LIMIT 100`,
      [search],
    );
    res.json({ packages: rows });
  } catch (err) { next(err); }
});

packagesRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      req.user!.role === 'admin'
        ? 'SELECT * FROM packages ORDER BY updated_at DESC LIMIT 200'
        : 'SELECT * FROM packages WHERE org_id = $1 ORDER BY updated_at DESC LIMIT 200',
      req.user!.role === 'admin' ? [] : [req.user!.org_id],
    );
    res.json({ packages: rows });
  } catch (err) { next(err); }
});

packagesRouter.post('/', requireAuth, requireRole('admin', 'agency_owner'), async (req, res, next) => {
  try {
    if (!req.user!.org_id) throw notFound('User has no organisation');
    const body = parseBody(packageWithDaysSchema, req.body);
    // A package must have at least one itinerary day when publishing.
    if (body.status === 'published' && body.days.length === 0) {
      throw unprocessable('A published package needs at least one itinerary day');
    }
    const dayNumbers = new Set(body.days.map((d) => d.day_number));
    if (dayNumbers.size !== body.days.length) throw unprocessable('Duplicate day numbers in itinerary');
    const pkg = await withTransaction(async (client) => {
      const dest = await client.query('SELECT id FROM destinations WHERE id = $1 AND org_id = $2', [body.destination_id, req.user!.org_id]);
      if (!dest.rows[0]) throw notFound('Destination not found');
      const inserted = await client.query(
        `INSERT INTO packages (org_id, destination_id, title, description, duration_days, base_price_minor, currency, status, inclusions, exclusions, image_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [req.user!.org_id, body.destination_id, body.title, body.description, body.duration_days,
         body.base_price_minor, body.currency, body.status, body.inclusions, body.exclusions, body.image_url ?? null],
      );
      for (const day of body.days) {
        await client.query(
          `INSERT INTO itinerary_days (package_id, day_number, title, activity, location, meal_plan, accommodation, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [inserted.rows[0].id, day.day_number, day.title, day.activity, day.location, day.meal_plan, day.accommodation, day.notes],
        );
      }
      await audit(client, req.user!, 'package', inserted.rows[0].id, 'package.created', { title: body.title, status: body.status });
      return inserted.rows[0];
    });
    res.status(201).json({ package: pkg });
  } catch (err) { next(err); }
});

packagesRouter.get('/:id', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT p.*, d.name AS destination_name, d.country
       FROM packages p JOIN destinations d ON d.id = p.destination_id WHERE p.id = $1`,
      [req.params.id],
    );
    const pkg = rows[0];
    if (!pkg) throw notFound();
    // Unauthenticated callers may only see published packages.
    if (!req.user && pkg.status !== 'published') throw notFound();
    if (req.user) assertOrgAccess(req.user, pkg.org_id);
    const days = await query('SELECT * FROM itinerary_days WHERE package_id = $1 ORDER BY day_number', [pkg.id]);
    const departures = await query('SELECT * FROM departures WHERE package_id = $1 ORDER BY departure_date', [pkg.id]);
    res.json({ package: pkg, days: days.rows, departures: departures.rows });
  } catch (err) { next(err); }
});

// euron: ignore-security loadOwned (packages.ts:122) compares req.user.org_id with the record and throws 404 for foreign orgs before any update
packagesRouter.patch('/:id', requireAuth, requireRole('admin', 'agency_owner'), async (req, res, next) => {
  try {
    const body = parseBody(packageSchema.partial(), req.body);
    const pkg = await loadOwned<{ id: string; org_id: string; status: string }>(
      poolQueryable, 'SELECT * FROM packages WHERE id = $1', [req.params.id], req.user!,
    );
    if (body.status === 'published') {
      const { rows: dayRows } = await query('SELECT 1 FROM itinerary_days WHERE package_id = $1 LIMIT 1', [pkg.id]);
      if (!dayRows.length) throw unprocessable('Cannot publish a package without itinerary days');
    }
    const fields = Object.keys(body) as (keyof typeof body)[];
    if (!fields.length) return res.json({ package: pkg });
    const set = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
    const { rows } = await query(`UPDATE packages SET ${set}, updated_at = now() WHERE id = $1 RETURNING *`, [pkg.id, ...fields.map((f) => body[f])]);
    await withTransaction(async (client) => {
      await audit(client, req.user!, 'package', pkg.id, 'package.updated', { fields });
    });
    res.json({ package: rows[0] });
  } catch (err) { next(err); }
});

// euron: ignore-security loadOwned (packages.ts:145) compares req.user.org_id with the record and throws 404 for foreign orgs before any update
packagesRouter.put('/:id/days', requireAuth, requireRole('admin', 'agency_owner'), async (req, res, next) => {
  try {
    const days = parseBody(z.array(itineraryDaySchema), req.body);
    const dayNumbers = new Set(days.map((d) => d.day_number));
    if (dayNumbers.size !== days.length) throw unprocessable('Duplicate day numbers in itinerary');
    const pkg = await loadOwned<{ id: string; org_id: string }>(
      poolQueryable, 'SELECT * FROM packages WHERE id = $1', [req.params.id], req.user!,
    );
    await withTransaction(async (client) => {
      await client.query('DELETE FROM itinerary_days WHERE package_id = $1', [pkg.id]);
      for (const day of days) {
        await client.query(
          `INSERT INTO itinerary_days (package_id, day_number, title, activity, location, meal_plan, accommodation, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [pkg.id, day.day_number, day.title, day.activity, day.location, day.meal_plan, day.accommodation, day.notes],
        );
      }
      await audit(client, req.user!, 'package', pkg.id, 'package.itinerary_replaced', { dayCount: days.length });
    });
    const { rows } = await query('SELECT * FROM itinerary_days WHERE package_id = $1 ORDER BY day_number', [pkg.id]);
    res.json({ days: rows });
  } catch (err) { next(err); }
});
