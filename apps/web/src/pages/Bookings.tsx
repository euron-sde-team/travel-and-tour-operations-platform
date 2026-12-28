import { useEffect, useState } from 'react';
import { api, formatMoney, type Booking } from '../api';
import { Badge, DataTable, EmptyState, Notice, PageHeading, PrimaryButton, Skeleton, humanize, statusTone, thClass, tdClass } from '../components/ui';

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

  if (!bookings) {
    return (
      <div className="space-y-6">
        <PageHeading title="Bookings" subtitle="Confirmed trips, in progress and completed travel." />
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
      </div>
    );
  }

  const shown = filter ? bookings.filter((b) => b.status === filter) : bookings;

  return (
    <div className="space-y-6">
      <PageHeading title="Bookings" subtitle="Confirmed trips, in progress and completed travel." />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter bookings by status">
        {['', 'confirmed', 'in_progress', 'completed', 'cancelled'].map((s) => (
          <button
            key={s || 'all'}
            type="button"
            onClick={() => setFilter(s)}
            aria-pressed={filter === s}
            className={`inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 py-2 text-sm font-semibold transition ${
              filter === s ? 'bg-ocean-600 text-white shadow-card' : 'border border-ink-200 bg-white text-ink-600 hover:bg-ink-50'
            }`}
          >
            {s ? humanize(s) : 'All'}
          </button>
        ))}
      </div>

      {bookings.length === 0 ? (
        <EmptyState title="No bookings yet" hint="Convert an accepted quotation into a booking to see it here." />
      ) : shown.length === 0 ? (
        <EmptyState title={`No ${humanize(filter)} bookings`} hint="Try a different filter, or convert an accepted quotation." />
      ) : (
        <DataTable>
          <thead>
            <tr className="border-b border-ink-100 bg-ink-50/60">
              <th className={thClass}>Reference</th>
              <th className={thClass}>Customer</th>
              <th className={`${thClass} hidden sm:table-cell`}>Travellers</th>
              <th className={`${thClass} text-right`}>Total</th>
              <th className={thClass}>Status</th>
              <th className={`${thClass} text-right`}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((b) => (
              <tr key={b.id} className="border-b border-ink-100 transition hover:bg-ocean-50/40 last:border-0">
                <td className={`${tdClass} font-semibold text-ink-950`}>{b.reference}</td>
                <td className={tdClass}>{b.customer_name}</td>
                <td className={`${tdClass} hidden tabular-nums sm:table-cell`}>{b.travellers}</td>
                <td className={`${tdClass} text-right font-semibold tabular-nums text-ink-950`}>{formatMoney(b.price_snapshot.total_minor, b.price_snapshot.currency)}</td>
                <td className={tdClass}><Badge tone={statusTone(b.status)}>{humanize(b.status)}</Badge></td>
                <td className={`${tdClass} text-right`}>
                  <PrimaryButton type="button" onClick={() => onOpen(b)}>Open</PrimaryButton>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
    </div>
  );
}
