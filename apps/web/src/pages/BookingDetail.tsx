import { useEffect, useState } from 'react';
import { api, formatMoney, type Booking } from '../api';
import { Badge, Card, Field, GhostButton, Notice, PrimaryButton, Spinner } from '../components/ui';
import { useAuth } from '../auth';

interface Payment { id: string; kind: string; amount_minor: number; method: string; status: string; note: string; }
interface ServiceRow { id: string; service_type: string; description: string; supplier_reference: string | null; status: string; quantity: number; total_cost_minor: number; }

export default function BookingDetail({ booking, onBack }: { booking: Booking; onBack: () => void }) {
  const { user } = useAuth();
  const [detail, setDetail] = useState<any>(null);
  const [payments, setPayments] = useState<{ payments: Payment[]; summary: any } | null>(null);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [payKind, setPayKind] = useState('deposit');
  const [payAmount, setPayAmount] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  const load = async () => {
    try {
      const [d, p, s] = await Promise.all([
        api.get(`/bookings/${booking.id}`),
        api.get<{ payments: Payment[]; summary: any }>(`/payments/by-booking/${booking.id}`),
        api.get<{ services: ServiceRow[] }>(`/booking-services/by-booking/${booking.id}`),
      ]);
      setDetail(d); setPayments(p); setServices(s.services);
    } catch (err) { setError(err); }
  };

  useEffect(() => { void load(); /* eslint-disable-line */ }, [booking.id]);

  const recordPayment = async () => {
    setPayBusy(true); setError(null);
    try {
      await api.post('/payments', {
        booking_id: booking.id, kind: payKind, amount_minor: Math.round(Number(payAmount) * 100), method: 'card', note: '',
      });
      setPayAmount('');
      await load();
    } catch (err) { setError(err); } finally { setPayBusy(false); }
  };

  const advance = async (path: string) => {
    try { await api.post(path); await load(); } catch (err) { setError(err); }
  };

  const canFinance = user?.role === 'finance' || user?.role === 'agency_owner' || user?.role === 'admin';

  if (!detail) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Booking {booking.reference} — {booking.customer_name}</h2>
        <GhostButton type="button" onClick={onBack}>← Back to bookings</GhostButton>
      </div>
      <Notice error={error} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="font-semibold">Status &amp; price (snapshot)</h3>
          <p className="mt-2"><Badge tone={booking.status === 'cancelled' ? 'red' : 'green'}>{booking.status}</Badge></p>
          <p className="mt-3 text-sm">Total <strong className="tabular-nums">{formatMoney(booking.price_snapshot.total_minor, booking.price_snapshot.currency)}</strong> · Deposit {formatMoney(booking.price_snapshot.deposit_minor, booking.price_snapshot.currency)}</p>
          {payments && (
            <p className="text-sm text-slate-600">Paid {formatMoney(payments.summary.paid_minor)} · Outstanding {formatMoney(payments.summary.outstanding_minor)}</p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {booking.status === 'confirmed' && <PrimaryButton type="button" onClick={() => advance(`/bookings/${booking.id}/start`)}>Start trip</PrimaryButton>}
            {booking.status === 'in_progress' && <PrimaryButton type="button" onClick={() => advance(`/bookings/${booking.id}/complete`)}>Complete</PrimaryButton>}
            {booking.status !== 'cancelled' && booking.status !== 'completed' && (
              <GhostButton type="button" onClick={() => advance(`/bookings/${booking.id}/cancel`)}>Cancel booking</GhostButton>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="font-semibold">Payments</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {payments?.payments.map((p) => (
              <li key={p.id} className="flex justify-between"><span>{p.kind} · {p.method}</span><span className="tabular-nums">{formatMoney(p.amount_minor)}</span></li>
            ))}
            {payments?.payments.length === 0 && <li className="text-slate-500">No payments recorded.</li>}
          </ul>
          {canFinance && booking.status !== 'cancelled' && (
            <div className="mt-4 grid grid-cols-3 gap-2">
              <select className="rounded-md border border-slate-300 px-2 py-2 text-sm" value={payKind} onChange={(e) => setPayKind(e.target.value)}>
                <option value="deposit">Deposit</option>
                <option value="instalment">Instalment</option>
                <option value="balance">Balance</option>
              </select>
              <Field label="Amount" type="number" step="0.01" min="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
              <div className="flex items-end"><PrimaryButton type="button" disabled={payBusy || !payAmount} onClick={recordPayment}>Record</PrimaryButton></div>
            </div>
          )}
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h3 className="font-semibold">Supplier services</h3>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {services.map((s) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span><strong>{s.service_type}</strong> — {s.description} {s.supplier_reference && `· ref ${s.supplier_reference}`}</span>
                <Badge tone={s.status === 'confirmed' ? 'green' : s.status === 'cancelled' ? 'red' : 'amber'}>{s.status}</Badge>
              </li>
            ))}
            {services.length === 0 && <li className="py-2 text-slate-500">No supplier services yet.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
