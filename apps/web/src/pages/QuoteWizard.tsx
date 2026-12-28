import { useEffect, useState, type FormEvent } from 'react';
import { api, formatMoney, type Departure, type Package, type Quotation } from '../api';
import { Card, Field, Select, PrimaryButton, GhostButton, Notice, Spinner, Badge } from '../components/ui';

interface Props {
  packageId: string;
  onCreated?: (q: Quotation) => void;
  onClose: () => void;
}

export default function QuoteWizard({ packageId, onCreated, onClose }: Props) {
  const [pkg, setPkg] = useState<Package | null>(null);
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [form, setForm] = useState({
    departure_id: '', customer_name: '', customer_email: '', travellers: 2, adults: 2, children: 0, rooms: 1,
    markup_pct: 0, discount_pct: 0, tax_pct: 0, valid_until: '',
  });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<{ package: Package; days: unknown[] }>(`/packages/${packageId}`)
      .then(({ package: p }) => setPkg(p))
      .catch(setError);
    api.get<{ departures: Departure[] }>(`/departures?package_id=${packageId}`)
      .then(({ departures }) => {
        setDepartures(departures.filter((d) => d.status === 'open'));
        if (departures.length) setForm((f) => ({ ...f, departure_id: departures[0].id }));
      })
      .catch(setError);
  }, [packageId]);

  const set = (key: string, value: string | number) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { quotation } = await api.post<{ quotation: Quotation }>('/quotations', {
        ...form,
        package_id: packageId,
        departure_id: form.departure_id || null,
        travellers: Number(form.travellers),
        adults: Number(form.adults),
        children: Number(form.children),
        rooms: Number(form.rooms),
        addons: [],
      });
      onCreated?.(quotation);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  if (!pkg) return <Spinner />;
  return (
    <Card className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">New quotation — {pkg.title}</h2>
        <GhostButton type="button" onClick={onClose}>Close</GhostButton>
      </div>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Select label="Departure" value={form.departure_id} onChange={(e) => set('departure_id', e.target.value)}>
          <option value="">Flexible / no departure yet</option>
          {departures.map((d) => (
            <option key={d.id} value={d.id}>
              {d.departure_date} · {d.seats_remaining} of {d.capacity_seats} seats left
            </option>
          ))}
        </Select>
        <Field label="Valid until" type="date" value={form.valid_until} onChange={(e) => set('valid_until', e.target.value)} />
        <Field label="Customer name" required value={form.customer_name} onChange={(e) => set('customer_name', e.target.value)} />
        <Field label="Customer email" type="email" required value={form.customer_email} onChange={(e) => set('customer_email', e.target.value)} />
        <Field label="Travellers" type="number" min={1} value={form.travellers} onChange={(e) => set('travellers', e.target.value)} />
        <Field label="Adults" type="number" min={0} value={form.adults} onChange={(e) => set('adults', e.target.value)} />
        <Field label="Children" type="number" min={0} value={form.children} onChange={(e) => set('children', e.target.value)} />
        <Field label="Rooms" type="number" min={1} value={form.rooms} onChange={(e) => set('rooms', e.target.value)} />
        <Field label="Markup %" type="number" min={0} max={100} step="0.5" value={form.markup_pct} onChange={(e) => set('markup_pct', e.target.value)} />
        <Field label="Discount %" type="number" min={0} max={100} step="0.5" value={form.discount_pct} onChange={(e) => set('discount_pct', e.target.value)} />
        <Field label="Tax %" type="number" min={0} max={100} step="0.5" value={form.tax_pct} onChange={(e) => set('tax_pct', e.target.value)} />
        <div className="flex items-end gap-2">
          <span className="text-sm text-slate-500">Base {formatMoney(pkg.base_price_minor, pkg.currency)} / traveller</span>
        </div>
        <div className="sm:col-span-2">
          <Notice error={error} />
          <PrimaryButton type="submit" disabled={busy} className="mt-2">
            {busy ? 'Creating…' : 'Create quotation'}
          </PrimaryButton>
        </div>
      </form>
    </Card>
  );
}

export function QuotationCard({ quotation, onChanged }: { quotation: Quotation; onChanged?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const s = quotation.price_snapshot;

  const act = async (path: string, body?: unknown) => {
    setBusy(true);
    setError(null);
    try {
      await api.post(path, body);
      onChanged?.();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{quotation.customer_name} <span className="font-normal text-slate-500">· {quotation.travellers} travellers</span></h3>
        <Badge tone={quotation.status === 'accepted' ? 'green' : quotation.status === 'sent' ? 'blue' : 'amber'}>{quotation.status}</Badge>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <div>Base <dd className="font-medium tabular-nums">{formatMoney(s.base_total_minor, s.currency)}</dd></div>
        <div>Markup <dd className="font-medium tabular-nums">{formatMoney(s.markup_amount_minor, s.currency)}</dd></div>
        <div>Discount <dd className="font-medium tabular-nums">−{formatMoney(s.discount_amount_minor, s.currency)}</dd></div>
        <div>Tax <dd className="font-medium tabular-nums">{formatMoney(s.tax_amount_minor, s.currency)}</dd></div>
      </dl>
      <p className="mt-3 text-sm">Total <strong className="text-base tabular-nums">{formatMoney(s.total_minor, s.currency)}</strong> · Deposit due {formatMoney(s.deposit_minor, s.currency)}</p>
      <Notice error={error} />
      <div className="mt-4 flex flex-wrap gap-2">
        {quotation.status === 'draft' && <PrimaryButton disabled={busy} onClick={() => act(`/quotations/${quotation.id}/send`)}>Send</PrimaryButton>}
        {quotation.status === 'accepted' && <PrimaryButton disabled={busy} onClick={() => act(`/quotations/${quotation.id}/convert`, { idempotency_key: `ui-${quotation.id}` })}>Convert to booking</PrimaryButton>}
      </div>
    </Card>
  );
}
