import { useEffect, useState } from 'react';
import { api, formatMoney, type Booking } from '../api';
import { Badge, Card, EmptyState, Notice, Spinner } from '../components/ui';

export default function TravellerPortal() {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [selected, setSelected] = useState<Booking | null>(null);
  const [detail, setDetail] = useState<any>(null);

  useEffect(() => {
    api.get<{ bookings: Booking[] }>('/traveller/bookings')
      .then(({ bookings }) => setBookings(bookings))
      .catch(setError);
  }, []);

  const open = async (b: Booking) => {
    setSelected(b);
    try {
      const d = await api.get(`/traveller/bookings/${b.id}`);
      setDetail(d);
    } catch (err) { setError(err); }
  };

  if (error) return <Notice error={error} />;
  if (!bookings) return <Spinner />;

  if (selected && detail) {
    return (
      <div className="space-y-4">
        <h2 className="text-lg font-semibold">Booking {detail.booking.reference} — {detail.booking.customer_name}</h2>
        <Card className="p-5">
          <p className="text-sm">Departure {detail.booking.departure_date} → {detail.booking.return_date} · {detail.booking.travellers} travellers</p>
          <p className="mt-2 text-sm">Total <strong className="tabular-nums">{formatMoney(detail.payment_summary.total_minor)}</strong> · Paid {formatMoney(detail.payment_summary.paid_minor)} · Outstanding {formatMoney(detail.payment_summary.outstanding_minor)}</p>
          <h3 className="mt-4 font-semibold">Itinerary</h3>
          <ol className="mt-2 space-y-1 text-sm">
            {detail.days.map((d: any) => <li key={d.id}><strong>Day {d.day_number}</strong> — {d.title} ({d.location})</li>)}
          </ol>
          <h3 className="mt-4 font-semibold">Vouchers</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {detail.vouchers.map((v: any) => <li key={v.id}>{v.description} — ref {v.supplier_reference ?? '—'}</li>)}
            {detail.vouchers.length === 0 && <li className="text-slate-500">No vouchers issued yet.</li>}
          </ul>
        </Card>
        <button type="button" onClick={() => { setSelected(null); setDetail(null); }} className="text-sm font-medium text-blue-600 hover:underline">← Back to my bookings</button>
      </div>
    );
  }

  if (bookings.length === 0) return <EmptyState title="No bookings yet" hint="Bookings you confirm will appear here." />;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {bookings.map((b) => (
        <Card key={b.id} className="p-4">
          <div className="flex items-center justify-between"><h3 className="font-semibold">{b.reference}</h3><Badge tone={b.status === 'cancelled' ? 'red' : 'green'}>{b.status}</Badge></div>
          <p className="mt-1 text-sm text-slate-600">{b.travellers} travellers · {formatMoney(b.price_snapshot.total_minor)}</p>
          <button type="button" onClick={() => void open(b)} className="mt-3 text-sm font-medium text-blue-600 hover:underline">View trip →</button>
        </Card>
      ))}
    </div>
  );
}
