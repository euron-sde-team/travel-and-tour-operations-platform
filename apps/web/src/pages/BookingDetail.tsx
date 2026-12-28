import { useEffect, useState } from 'react';
import { api, formatMoney, type Booking } from '../api';
import { Badge, Card, Field, GhostButton, Notice, PrimaryButton, Select, Spinner, formatDate, humanize, statusTone } from '../components/ui';
import { useAuth } from '../auth';

interface Payment { id: string; kind: string; amount_minor: number; method: string; status: string; note: string; }
interface ServiceRow { id: string; service_type: string; description: string; supplier_reference: string | null; status: string; quantity: number; total_cost_minor: number; }

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-sm text-ink-500">{label}</dt>
      <dd className="text-right text-sm font-semibold tabular-nums text-ink-900">{children}</dd>
    </div>
  );
}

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

  if (!detail) return <Spinner label="Loading booking…" />;

  const total = booking.price_snapshot.total_minor;
  const paid = payments?.summary?.paid_minor ?? 0;
  const outstanding = payments?.summary?.outstanding_minor ?? 0;
  const paidPct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <button type="button" onClick={onBack} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-ocean-700 hover:underline">
            <span aria-hidden="true">←</span> Back to bookings
          </button>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-ink-950">
            {booking.reference} <span className="font-normal text-ink-400">—</span> {booking.customer_name}
          </h1>
          <p className="mt-1 text-[15px] text-ink-500">{booking.travellers} travellers · booked {formatDate(booking.created_at)}</p>
        </div>
        <Badge tone={statusTone(booking.status)}>{humanize(booking.status)}</Badge>
      </div>

      <Notice error={error} />

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Price & progress */}
        <Card className="p-6 lg:col-span-2">
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">Price snapshot</h2>
          <dl className="mt-3 divide-y divide-ink-100">
            <Row label="Total">{formatMoney(total, booking.price_snapshot.currency)}</Row>
            <Row label="Deposit due">{formatMoney(booking.price_snapshot.deposit_minor, booking.price_snapshot.currency)}</Row>
            <Row label="Paid">{formatMoney(paid)}</Row>
            <Row label="Outstanding">{formatMoney(outstanding)}</Row>
          </dl>
          <div className="mt-5">
            <div className="flex justify-between text-xs font-medium text-ink-500"><span>Collected</span><span className="tabular-nums">{paidPct}%</span></div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-100" role="progressbar" aria-valuenow={paidPct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-gradient-to-r from-ocean-500 to-ocean-600 transition-all duration-300" style={{ width: `${paidPct}%` }} />
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {booking.status === 'confirmed' && <PrimaryButton type="button" onClick={() => advance(`/bookings/${booking.id}/start`)}>Start trip</PrimaryButton>}
            {booking.status === 'in_progress' && <PrimaryButton type="button" onClick={() => advance(`/bookings/${booking.id}/complete`)}>Complete</PrimaryButton>}
            {booking.status !== 'cancelled' && booking.status !== 'completed' && (
              <GhostButton type="button" onClick={() => advance(`/bookings/${booking.id}/cancel`)}>Cancel booking</GhostButton>
            )}
          </div>
        </Card>

        {/* Payments */}
        <Card className="p-6 lg:col-span-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">Payments</h2>
          <ul className="mt-3 divide-y divide-ink-100">
            {payments?.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <span className="text-sm text-ink-800"><strong className="font-semibold capitalize">{humanize(p.kind)}</strong> · {p.method}</span>
                <span className="flex items-center gap-3">
                  <span className="tabular-nums font-semibold text-ink-950">{formatMoney(p.amount_minor)}</span>
                  <Badge tone={statusTone(p.status)}>{humanize(p.status)}</Badge>
                </span>
              </li>
            ))}
            {payments?.payments.length === 0 && <li className="py-3 text-sm text-ink-500">No payments recorded yet.</li>}
          </ul>
          {canFinance && booking.status !== 'cancelled' && (
            <form
              className="mt-5 grid gap-4 border-t border-ink-100 pt-5 sm:grid-cols-3"
              onSubmit={(e) => { e.preventDefault(); void recordPayment(); }}
            >
              <Select label="Type" value={payKind} onChange={(e) => setPayKind(e.target.value)}>
                <option value="deposit">Deposit</option>
                <option value="instalment">Instalment</option>
                <option value="balance">Balance</option>
              </Select>
              <Field label="Amount (USD)" type="number" step="0.01" min="0.01" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
              <div className="flex items-end"><PrimaryButton type="submit" disabled={payBusy || !payAmount} className="w-full">{payBusy ? 'Recording…' : 'Record payment'}</PrimaryButton></div>
            </form>
          )}
        </Card>

        {/* Supplier services */}
        <Card className="p-6 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">Supplier services</h2>
            <span className="text-sm text-ink-500">{services.length} service{services.length === 1 ? '' : 's'}</span>
          </div>
          <ul className="mt-3 divide-y divide-ink-100">
            {services.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <span className="min-w-0 text-sm">
                  <strong className="font-semibold capitalize text-ink-900">{humanize(s.service_type)}</strong>
                  <span className="text-ink-600"> — {s.description}</span>
                  {s.supplier_reference && <span className="block text-xs text-ink-500">Ref {s.supplier_reference}</span>}
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-sm tabular-nums text-ink-500">{s.quantity} × {formatMoney(s.total_cost_minor)}</span>
                  <Badge tone={statusTone(s.status)}>{humanize(s.status)}</Badge>
                </span>
              </li>
            ))}
            {services.length === 0 && <li className="py-3 text-sm text-ink-500">No supplier services yet.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}
