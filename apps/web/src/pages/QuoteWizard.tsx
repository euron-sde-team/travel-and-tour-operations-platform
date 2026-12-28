import { useEffect, useState, type FormEvent } from 'react';
import { api, formatMoney, type Departure, type Package, type Quotation } from '../api';
import { Badge, Card, Field, Select, PrimaryButton, GhostButton, Notice, Spinner, formatDate, humanize, statusTone } from '../components/ui';

interface Props {
  packageId: string;
  onCreated?: (q: Quotation) => void;
  onClose: () => void;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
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
    <Card className="p-6 sm:p-8 animate-fade-up">
      <div className="mb-7 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ocean-700">New quotation</p>
          <h2 className="mt-1 font-display text-3xl font-semibold tracking-tight text-ink-950">{pkg.title}</h2>
          <p className="mt-1 text-[15px] text-ink-500">Base {formatMoney(pkg.base_price_minor, pkg.currency)} per traveller · {pkg.duration_days} days</p>
        </div>
        <GhostButton type="button" onClick={onClose}>Close</GhostButton>
      </div>
      <form onSubmit={submit} className="space-y-8">
        <Section title="Trip">
          <Select label="Departure" value={form.departure_id} onChange={(e) => set('departure_id', e.target.value)}>
            <option value="">Flexible / no departure yet</option>
            {departures.map((d) => (
              <option key={d.id} value={d.id}>
                {formatDate(d.departure_date)} — {formatDate(d.return_date)} · {(d.seats_remaining ?? d.capacity_seats - (d.seats_taken ?? 0))} of {d.capacity_seats} seats left
              </option>
            ))}
          </Select>
          <Field label="Valid until" type="date" value={form.valid_until} onChange={(e) => set('valid_until', e.target.value)} />
        </Section>

        <Section title="Customer & travellers">
          <Field label="Customer name" required value={form.customer_name} onChange={(e) => set('customer_name', e.target.value)} autoComplete="name" />
          <Field label="Customer email" type="email" required value={form.customer_email} onChange={(e) => set('customer_email', e.target.value)} autoComplete="email" />
          <Field label="Travellers" type="number" min={1} value={form.travellers} onChange={(e) => set('travellers', e.target.value)} />
          <Field label="Adults" type="number" min={0} value={form.adults} onChange={(e) => set('adults', e.target.value)} />
          <Field label="Children" type="number" min={0} value={form.children} onChange={(e) => set('children', e.target.value)} />
          <Field label="Rooms" type="number" min={1} value={form.rooms} onChange={(e) => set('rooms', e.target.value)} />
        </Section>

        <Section title="Pricing adjustments">
          <Field label="Markup %" type="number" min={0} max={100} step="0.5" value={form.markup_pct} onChange={(e) => set('markup_pct', e.target.value)} />
          <Field label="Discount %" type="number" min={0} max={100} step="0.5" value={form.discount_pct} onChange={(e) => set('discount_pct', e.target.value)} />
          <Field label="Tax %" type="number" min={0} max={100} step="0.5" value={form.tax_pct} onChange={(e) => set('tax_pct', e.target.value)} />
        </Section>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-6">
          <p className="text-sm text-ink-500">The full breakdown is priced server-side and frozen on accept.</p>
          <div className="flex gap-2">
            <GhostButton type="button" onClick={onClose}>Cancel</GhostButton>
            <PrimaryButton type="submit" disabled={busy}>
              {busy ? 'Creating…' : 'Create quotation'}
            </PrimaryButton>
          </div>
        </div>
        <Notice error={error} />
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

  const rows: Array<[string, string, boolean?]> = [
    ['Base', formatMoney(s.base_total_minor, s.currency)],
    ['Addons', formatMoney(s.addons_total_minor, s.currency)],
    ['Markup', formatMoney(s.markup_amount_minor, s.currency)],
    ['Discount', `−${formatMoney(s.discount_amount_minor, s.currency)}`, true],
    ['Tax', formatMoney(s.tax_amount_minor, s.currency)],
  ];

  return (
    <Card className="overflow-hidden animate-fade-up">
      <div className="h-1 bg-gradient-to-r from-ocean-500 via-ocean-600 to-amber-brand" aria-hidden="true" />
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-xl font-semibold tracking-tight text-ink-950">{quotation.customer_name}</h3>
            <p className="mt-0.5 text-sm text-ink-500">
              {quotation.travellers} travellers · {humanize(quotation.status)}
              {quotation.valid_until && <> · valid until {formatDate(quotation.valid_until)}</>}
            </p>
          </div>
          <Badge tone={statusTone(quotation.status)}>{humanize(quotation.status)}</Badge>
        </div>

        <dl className="mt-5 divide-y divide-ink-100 rounded-xl border border-ink-100 bg-sand-50/60">
          {rows.map(([label, value, negative]) => (
            <div key={label} className="flex items-center justify-between px-4 py-2.5 text-sm">
              <dt className="text-ink-600">{label}</dt>
              <dd className={`font-medium tabular-nums ${negative ? 'text-red-600' : 'text-ink-900'}`}>{value}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between bg-ocean-950 px-4 py-3.5 text-white">
            <dt className="font-semibold">Total</dt>
            <dd className="font-display text-lg font-semibold tabular-nums">{formatMoney(s.total_minor, s.currency)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-sm text-ink-600">
          Deposit due <strong className="tabular-nums text-ink-900">{formatMoney(s.deposit_minor, s.currency)}</strong>
          {' · '}Balance <strong className="tabular-nums text-ink-900">{formatMoney(s.balance_minor, s.currency)}</strong>
        </p>

        <Notice error={error} />
        <div className="mt-5 flex flex-wrap gap-2">
          {quotation.status === 'draft' && <PrimaryButton disabled={busy} onClick={() => act(`/quotations/${quotation.id}/send`)}>{busy ? 'Working…' : 'Send to customer'}</PrimaryButton>}
          {quotation.status === 'accepted' && <PrimaryButton disabled={busy} onClick={() => act(`/quotations/${quotation.id}/convert`, { idempotency_key: `ui-${quotation.id}` })}>{busy ? 'Working…' : 'Convert to booking'}</PrimaryButton>}
        </div>
      </div>
    </Card>
  );
}
