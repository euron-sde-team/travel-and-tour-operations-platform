import { Router } from 'express';
import { query } from '../db/pool';
import { requireAuth, requireRole } from '../auth/session';

export const financeRouter = Router();

/** Per-booking financial summary: agreed total, collected, outstanding,
 *  supplier cost, refunds, and estimated margin (total - supplier cost). */
financeRouter.get('/summary', requireAuth, requireRole('admin', 'agency_owner', 'finance'), async (req, res, next) => {
  try {
    const scope = req.user!.role === 'admin' ? '' : ' AND b.org_id = $1';
    const params = req.user!.role === 'admin' ? [] : [req.user!.org_id];
    const { rows } = await query(
      `SELECT b.id, b.reference, b.customer_name, b.status, b.price_snapshot->>'total_minor' AS total_minor,
              COALESCE(SUM(p.amount_minor) FILTER (WHERE p.status = 'recorded' AND p.kind <> 'refund'), 0)::bigint AS collected_minor,
              COALESCE(SUM(-p.amount_minor) FILTER (WHERE p.status = 'recorded' AND p.kind = 'refund'), 0)::bigint AS refunded_minor,
              COALESCE(SUM(s.total_cost_minor) FILTER (WHERE s.status <> 'cancelled'), 0)::bigint AS supplier_cost_minor
       FROM bookings b
       LEFT JOIN payments p ON p.booking_id = b.id
       LEFT JOIN booking_services s ON s.booking_id = b.id
       WHERE 1=1${scope}
       GROUP BY b.id ORDER BY b.created_at DESC LIMIT 200`,
      params,
    );
    const enriched = rows.map((r: Record<string, unknown>) => {
      const total = Number(r.total_minor ?? 0);
      const collected = Number(r.collected_minor ?? 0);
      const supplierCost = Number(r.supplier_cost_minor ?? 0);
      return {
        ...r,
        total_minor: total,
        collected_minor: collected,
        outstanding_minor: total - collected,
        supplier_cost_minor: supplierCost,
        estimated_margin_minor: total - supplierCost,
      };
    });
    const totals = enriched.reduce(
      (acc: Record<string, number>, r: Record<string, number>) => ({
        total_minor: acc.total_minor + r.total_minor,
        collected_minor: acc.collected_minor + r.collected_minor,
        outstanding_minor: acc.outstanding_minor + r.outstanding_minor,
        supplier_cost_minor: acc.supplier_cost_minor + r.supplier_cost_minor,
        refunded_minor: acc.refunded_minor + Number(r.refunded_minor ?? 0),
      }),
      { total_minor: 0, collected_minor: 0, outstanding_minor: 0, supplier_cost_minor: 0, refunded_minor: 0 },
    );
    const byStatus: Record<string, number> = {};
    for (const r of rows) {
      const s = String(r.status);
      byStatus[s] = (byStatus[s] ?? 0) + 1;
    }
    const recentScope = req.user!.role === 'admin' ? '' : ' AND b.org_id = $1';
    const { rows: recent } = await query(
      `SELECT p.*, b.reference AS booking_reference
       FROM payments p JOIN bookings b ON b.id = p.booking_id
       WHERE p.status = 'recorded'${recentScope}
       ORDER BY p.recorded_at DESC LIMIT 10`,
      req.user!.role === 'admin' ? [] : [req.user!.org_id],
    );
    const summary = {
      gross_bookings_minor: totals.total_minor,
      collections_minor: totals.collected_minor,
      collected_minor: totals.collected_minor,
      outstanding_minor: totals.outstanding_minor,
      refunded_minor: totals.refunded_minor,
      supplier_cost_minor: totals.supplier_cost_minor,
      by_status: byStatus,
      recent_payments: recent,
    };
    res.json({ ...summary, summary, bookings: enriched, totals });
  } catch (err) { next(err); }
});

/** Agency dashboard aggregates for staff home screen. */
financeRouter.get('/dashboard', requireAuth, requireRole('admin', 'agency_owner', 'consultant', 'operations', 'finance'), async (req, res, next) => {
  try {
    const scope = req.user!.role === 'admin' ? '' : ' AND org_id = $1';
    const params = req.user!.role === 'admin' ? [] : [req.user!.org_id];
    const [departures, quotes, paymentsDue, services] = await Promise.all([
      query(`SELECT * FROM departures WHERE status = 'open' AND departure_date >= CURRENT_DATE${scope} ORDER BY departure_date LIMIT 10`, params),
      query(`SELECT COUNT(*)::int AS n FROM quotations WHERE status = 'sent'${scope}`, params),
      query(`SELECT COUNT(*)::int AS n FROM bookings WHERE status IN ('confirmed', 'in_progress')${scope}`, params),
      query(`SELECT COUNT(*)::int AS n FROM booking_services s JOIN bookings b ON b.id = s.booking_id WHERE s.status = 'requested'${scope}`, params),
    ]);
    res.json({
      upcoming_departures: departures.rows,
      quotations_awaiting_response: quotes.rows[0].n,
      active_bookings: paymentsDue.rows[0].n,
      supplier_tasks: services.rows[0].n,
    });
  } catch (err) { next(err); }
});
