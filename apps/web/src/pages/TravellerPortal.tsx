import { useEffect, useState } from 'react';
import { api, formatMoney, type Booking } from '../api';
import { Badge, Card, EmptyState, Notice, PageHeading, Spinner, formatDate, humanize, statusTone } from '../components/ui';

export default function TravellerPortal() {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [selected, setSelected] = useState<Booking | null>(null);
  const [detail, setDetail] = useState<any>(null);

  useEffect(() => {
    api.get<{ bookings: Booking[] }>('/traveller/me/bookings')
      .then(({ bookings }) => setBookings(bookings))
      .catch(setError);
  }, []);

  const open = async (b: Booking) => {
    setSelected(b);
    try {
      const d = await api.get(`/traveller/me/bookings/${b.id}`);
      setDetail(d);
    } catch (err) { setError(err); }
  };

  if (error) return <Notice error={error} />;
  if (!bookings) return <Spinner label="Loading your trips…" />;

  if (selected && detail) {
    const total = detail.payment_summary.total_minor;
    const paid = detail.payment_summary.paid_minor;
    const pct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
    return (
      <div className="space-y-6 animate-fade-up">
        <div>
          <button type="button" onClick={() => { setSelected(null); setDetail(null); }} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-ocean-700 hover:underline">
            <span aria-hidden="true">←</span> Back to my trips
          </button>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-ink-950">
              {detail.booking.reference} <span className="font-normal text-ink-400">—</span> {detail.booking.customer_name}
            </h1>
            <Badge tone={statusTone(detail.booking.status)}>{humanize(detail.booking.status)}</Badge>
          </div>
        </div>

        <Card className="p-6">
          <dl className="grid gap-5 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">Departure</dt>
              <dd className="mt-1 font-display text-lg font-semibold text-ink-950">{formatDate(detail.booking.departure_date)}</dd>
              <dd className="text-sm text-ink-500">Returns {formatDate(detail.booking.return_date)}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">Travellers</dt>
              <dd className="mt-1 font-display text-lg font-semibold tabular-nums text-ink-950">{detail.booking.travellers}</dd>
              <dd className="text-sm text-ink-500">{detail.booking.rooms} room{detail.booking.rooms === 1 ? '' : 's'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">Payments</dt>
              <dd className="mt-1 font-display text-lg font-semibold tabular-nums text-ink-950">{formatMoney(total)}</dd>
              <dd className="text-sm text-ink-500">Paid {formatMoney(paid)} · {formatMoney(detail.payment_summary.outstanding_minor)} outstanding</dd>
            </div>
          </dl>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-ink-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Payment progress">
            <div className="h-full rounded-full bg-gradient-to-r from-ocean-500 to-ocean-600 transition-all duration-300" style={{ width: `${pct}%` }} />
          </div>
        </Card>

        <Card className="p-6">
          <h2 className="font-display text-xl font-semibold text-ink-950">Itinerary</h2>
          <ol className="mt-4 space-y-0">
            {detail.days.map((d: any, i: number) => (
              <li key={d.id} className="flex gap-4">
                <div className="flex flex-col items-center">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ocean-600 font-display text-sm font-semibold tabular-nums text-white">{d.day_number}</span>
                  {i < detail.days.length - 1 && <span className="w-px flex-1 bg-ink-200" aria-hidden="true" />}
                </div>
                <div className="pb-5 pt-1.5">
                  <p className="font-semibold text-ink-950">{d.title} <span className="font-normal text-ink-500">· {d.location}</span></p>
                  <p className="mt-0.5 text-sm leading-relaxed text-ink-600">{d.activity}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <Card className="p-6">
          <h2 className="font-display text-xl font-semibold text-ink-950">Vouchers</h2>
          <ul className="mt-3 divide-y divide-ink-100">
            {detail.vouchers.map((v: any) => (
              <li key={v.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                <span className="text-ink-800">{v.description}</span>
                <span className="text-ink-500">Ref {v.supplier_reference ?? '—'}</span>
              </li>
            ))}
            {detail.vouchers.length === 0 && <li className="py-3 text-sm text-ink-500">No vouchers issued yet.</li>}
          </ul>
        </Card>
      </div>
    );
  }

  if (bookings.length === 0) return <EmptyState title="No trips yet" hint="Bookings you confirm will appear here." />;

  return (
    <div className="space-y-6">
      <PageHeading title="My trips" subtitle="Your bookings, itineraries and vouchers — all in one place." />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {bookings.map((b) => (
          <article key={b.id} className="flex animate-fade-up flex-col rounded-2xl border border-ink-100 bg-white p-5 shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-lift">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display text-xl font-semibold tracking-tight text-ink-950">{b.reference}</h3>
              <Badge tone={statusTone(b.status)}>{humanize(b.status)}</Badge>
            </div>
            <p className="mt-2 text-sm text-ink-500">{b.travellers} travellers · booked {formatDate(b.created_at)}</p>
            <p className="mt-3 font-display text-2xl font-semibold tabular-nums text-ink-950">{formatMoney(b.price_snapshot.total_minor, b.price_snapshot.currency)}</p>
            <button
              type="button"
              onClick={() => void open(b)}
              className="mt-5 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-ocean-600 px-4 py-2.5 text-sm font-semibold text-white transition duration-150 hover:bg-ocean-700 active:scale-[0.98]"
            >
              View trip <span aria-hidden="true">→</span>
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
