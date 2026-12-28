import { useEffect, useState } from 'react';
import { api, formatMoney, type Departure, type Package } from '../api';
import { Badge, Card, EmptyState, Notice, Spinner } from '../components/ui';

export default function Departures() {
  const [rows, setRows] = useState<Array<Departure & { package_title?: string }> | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api.get<{ departures: Array<Departure & { package_title?: string }> }>('/departures')
      .then(({ departures }) => setRows(departures))
      .catch(setError);
  }, []);

  if (error) return <Notice error={error} />;
  if (!rows) return <Spinner />;
  if (rows.length === 0) return <EmptyState title="No departures yet" hint="Create a departure for a published package." />;

  return (
    <Card>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
            <th className="px-4 py-3">Package</th>
            <th className="px-4 py-3">Departure</th>
            <th className="px-4 py-3">Return</th>
            <th className="px-4 py-3">Seats</th>
            <th className="px-4 py-3">Price</th>
            <th className="px-4 py-3">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id} className="border-b border-slate-100 last:border-0">
              <td className="px-4 py-3 font-medium">{d.package_title ?? d.package_id.slice(0, 8)}</td>
              <td className="px-4 py-3 tabular-nums">{d.departure_date}</td>
              <td className="px-4 py-3 tabular-nums">{d.return_date}</td>
              <td className="px-4 py-3 tabular-nums">{d.seats_taken} / {d.capacity_seats} taken</td>
              <td className="px-4 py-3 tabular-nums">{formatMoney(d.base_price_minor)}</td>
              <td className="px-4 py-3"><Badge tone={d.status === 'open' ? 'green' : d.status === 'closed' ? 'amber' : 'red'}>{d.status}</Badge></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

export type { Package };
