import { useEffect, useState } from 'react';
import { api, formatMoney, type Departure } from '../api';
import { Badge, DataTable, EmptyState, Notice, PageHeading, Skeleton, formatDate, humanize, statusTone, thClass, tdClass } from '../components/ui';

export default function Departures() {
  const [rows, setRows] = useState<Array<Departure & { package_title?: string }> | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api.get<{ departures: Array<Departure & { package_title?: string }> }>('/departures')
      .then(({ departures }) => setRows(departures))
      .catch(setError);
  }, []);

  if (error) return <Notice error={error} />;

  if (!rows) {
    return (
      <div className="space-y-6">
        <PageHeading title="Departures" subtitle="Fixed-date departures, capacity and booking cut-offs." />
        <div className="space-y-3">{[0, 1].map((i) => <Skeleton key={i} className="h-16" />)}</div>
      </div>
    );
  }

  if (rows.length === 0) return <EmptyState title="No departures yet" hint="Create a departure for a published package." />;

  return (
    <div className="space-y-6">
      <PageHeading title="Departures" subtitle="Fixed-date departures, capacity and booking cut-offs." />
      <DataTable>
        <thead>
          <tr className="border-b border-ink-100 bg-ink-50/60">
            <th className={thClass}>Package</th>
            <th className={thClass}>Departure</th>
            <th className={`${thClass} hidden md:table-cell`}>Return</th>
            <th className={thClass}>Seats</th>
            <th className={`${thClass} text-right`}>Price</th>
            <th className={thClass}>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => {
            const taken = d.seats_taken ?? 0;
            const pct = d.capacity_seats > 0 ? Math.min(100, Math.round((taken / d.capacity_seats) * 100)) : 0;
            return (
              <tr key={d.id} className="border-b border-ink-100 transition hover:bg-ocean-50/40 last:border-0">
                <td className={`${tdClass} font-semibold text-ink-950`}>{d.package_title ?? d.package_id.slice(0, 8)}</td>
                <td className={`${tdClass} tabular-nums`}>{formatDate(d.departure_date)}</td>
                <td className={`${tdClass} hidden tabular-nums md:table-cell`}>{formatDate(d.return_date)}</td>
                <td className={`${tdClass} min-w-40`}>
                  <div className="flex items-center gap-2.5">
                    <span className="tabular-nums">{taken} / {d.capacity_seats}</span>
                    <span className="h-1.5 w-20 overflow-hidden rounded-full bg-ink-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${pct}% of seats taken`}>
                      <span className={`block h-full rounded-full ${pct >= 90 ? 'bg-amber-brand' : 'bg-ocean-500'}`} style={{ width: `${pct}%` }} />
                    </span>
                  </div>
                </td>
                <td className={`${tdClass} text-right font-semibold tabular-nums text-ink-950`}>{formatMoney(d.base_price_minor)}</td>
                <td className={tdClass}><Badge tone={statusTone(d.status)}>{humanize(d.status)}</Badge></td>
              </tr>
            );
          })}
        </tbody>
      </DataTable>
    </div>
  );
}
