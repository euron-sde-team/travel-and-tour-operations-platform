import { useEffect, useState } from 'react';
import { api, formatMoney, type Booking } from '../api';
import { Badge, Card, EmptyState, GhostButton, Notice, PrimaryButton, Spinner } from '../components/ui';

export default function Bookings({ onOpen }: { onOpen: (b: Booking) => void }) {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    api.get<{ bookings: Booking[] }>('/bookings')
      .then(({ bookings }) => setBookings(bookings))
      .catch(setError);
  }, []);

  if (error) return <Notice error={error} />;
  if (!bookings) return <Spinner />;

  const shown = filter ? bookings.filter((b) => b.status === filter) : bookings;
  if (bookings.length === 0) return <EmptyState title="No bookings yet" hint="Convert an accepted quotation into a booking to see it here." />;

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {['', 'confirmed', 'in_progress', 'completed', 'cancelled'].map((s) => (
          <GhostButton key={s || 'all'} type="button" onClick={() => setFilter(s)} className={filter === s ? 'border-blue-600 text-blue-700' : ''}>
            {s || 'All'}
          </GhostButton>
        ))}
      </div>
      <Card>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="px-4 py-3">Reference</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Travellers</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((b) => (
              <tr key={b.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3 font-medium">{b.reference}</td>
                <td className="px-4 py-3">{b.customer_name}</td>
                <td className="px-4 py-3 tabular-nums">{b.travellers}</td>
                <td className="px-4 py-3 tabular-nums">{formatMoney(b.price_snapshot.total_minor, b.price_snapshot.currency)}</td>
                <td className="px-4 py-3"><Badge tone={b.status === 'confirmed' ? 'green' : b.status === 'cancelled' ? 'red' : 'blue'}>{b.status}</Badge></td>
                <td className="px-4 py-3 text-right">
                  <PrimaryButton type="button" onClick={() => onOpen(b)}>Open</PrimaryButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
