import type { ReactNode, ButtonHTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes } from 'react';
import { ApiError } from '../api';

/* ------------------------------------------------------------------ icons */
const ICON_PATHS: Record<string, string> = {
  packages: 'M12 3l9 4.5v9L12 21l-9-4.5v-9L12 3z M3 7.5l9 4.5 9-4.5 M12 12v9',
  quote: 'M4 5h16v11H8l-4 4V5z M8 9h8 M8 12h5',
  bookings: 'M5 3h14v18l-7-4-7 4V3z M9 8h6 M9 12h6',
  departures: 'M3 12h18 M6 12l2.5-6h7L18 12 M6 12l1.5 6h9L18 12 M12 18v3',
  finance: 'M4 19V5 M4 19h16 M8 15v-4 M12 15V8 M16 15v-2',
  trips: 'M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11z M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  plane: 'M2.5 12l18-7-5.5 7 5.5 7-18-7z M15 12H9.5',
  logout: 'M14 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3 M10 8l-4 4 4 4 M6 12h10',
  check: 'M4 12.5l5 5L20 6.5',
  x: 'M6 6l12 12M18 6L6 18',
  arrow: 'M4 12h16 M14 6l6 6-6 6',
  back: 'M20 12H4 M10 6l-6 6 6 6',
  calendar: 'M5 5h14v15H5z M5 9h14 M8.5 3v4 M15.5 3v4',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5 M16 4.5a3.5 3.5 0 0 1 0 7 M17.5 14.7c2.4.5 4.5 2.5 4.5 5.3',
  money: 'M4 8h16 M4 8v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8 M12 8v12',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M15 9l-2 5-4 1 2-5 4-1z',
};

export function Icon({ name, className = 'h-5 w-5' }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={ICON_PATHS[name] ?? ''} />
    </svg>
  );
}

/* --------------------------------------------------------------- buttons */
export function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  const { className = '', ...rest } = props;
  return (
    <button
      {...rest}
      className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    />
  );
}

export function PrimaryButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <Button {...props} className={`bg-ocean-600 text-white shadow-card hover:bg-ocean-700 ${props.className ?? ''}`} />;
}

export function AccentButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <Button {...props} className={`bg-amber-brand text-ink-950 shadow-card hover:bg-amber-brand-deep hover:text-white ${props.className ?? ''}`} />;
}

export function GhostButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <Button {...props} className={`border border-ink-200 bg-white text-ink-700 hover:border-ink-300 hover:bg-ink-50 ${props.className ?? ''}`} />;
}

/* ----------------------------------------------------------------- fields */
const inputClass =
  'w-full min-h-11 rounded-lg border border-ink-200 bg-white px-3.5 py-2.5 text-[15px] text-ink-900 shadow-card outline-none transition placeholder:text-ink-400 focus:border-ocean-500 focus:ring-2 focus:ring-ocean-100 disabled:opacity-60';

export function Field(props: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-medium text-ink-700">{label}</span>
      <input {...rest} className={inputClass} />
    </label>
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const { label, children, ...rest } = props;
  return (
    <label className="block text-sm">
      <span className="mb-1.5 block font-medium text-ink-700">{label}</span>
      <select {...rest} className={inputClass}>{children}</select>
    </label>
  );
}

/* ----------------------------------------------------------------- badges */
export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'green' | 'amber' | 'red' | 'blue' | 'teal' }) {
  const tones: Record<string, string> = {
    slate: 'bg-ink-100 text-ink-600 ring-ink-200',
    green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    amber: 'bg-amber-50 text-amber-800 ring-amber-200',
    red: 'bg-red-50 text-red-700 ring-red-200',
    blue: 'bg-sky-50 text-sky-700 ring-sky-200',
    teal: 'bg-ocean-50 text-ocean-700 ring-ocean-200',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${tones[tone]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse-dot" aria-hidden="true" />
      {children}
    </span>
  );
}

/** Map a domain status string to a badge tone. */
export function statusTone(status: string): 'slate' | 'green' | 'amber' | 'red' | 'blue' | 'teal' {
  switch (status) {
    case 'confirmed': case 'accepted': case 'published': case 'open': case 'confirmed_at':
    case 'completed': case 'converted': case 'paid': case 'active':
      return 'green';
    case 'cancelled': case 'rejected': case 'expired':
      return 'red';
    case 'in_progress': case 'sent': case 'draft': case 'requested': case 'unconfirmed':
      return 'amber';
    case 'closed': case 'archived': case 'void':
      return 'slate';
    default:
      return 'teal';
  }
}

/* ------------------------------------------------------------------ cards */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-ink-100 bg-white shadow-card ${className}`}>{children}</div>;
}

export function PageHeading({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink-950">{title}</h1>
        {subtitle && <p className="mt-1 text-[15px] text-ink-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function StatCard({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: string; icon?: string }) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">{label}</p>
          <p className="mt-2 font-display text-[28px] font-semibold leading-none tabular-nums text-ink-950">{value}</p>
          {hint && <p className="mt-2 text-sm text-ink-500">{hint}</p>}
        </div>
        {icon && <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ocean-50 text-ocean-700 ring-1 ring-inset ring-ocean-100"><Icon name={icon} /></span>}
      </div>
    </Card>
  );
}

/* -------------------------------------------------------------- table shell */
export function DataTable({ children }: { children: ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">{children}</table>
      </div>
    </Card>
  );
}

export const thClass = 'px-5 py-3.5 text-left text-xs font-semibold uppercase tracking-[0.08em] text-ink-500';
export const tdClass = 'px-5 py-4 align-middle text-ink-800';

/* ------------------------------------------------------------ other states */
export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-ink-200 bg-white/70 px-6 py-14 text-center animate-fade-in">
      <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-ocean-50 text-ocean-600 ring-1 ring-inset ring-ocean-100"><Icon name="compass" /></span>
      <p className="font-display text-lg font-semibold text-ink-900">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-sm text-sm text-ink-500">{hint}</p>}
    </div>
  );
}

export function Notice({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof ApiError
    ? (error.status === 403 ? 'You do not have permission to do this.' : error.message)
    : error instanceof Error ? error.message : 'Something went wrong.';
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-inset ring-red-200 animate-fade-in">
      <Icon name="x" className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

/** Skeleton that mirrors a real layout while data loads. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-ink-100 ${className}`} />;
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-12 text-sm text-ink-500 animate-fade-in">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-ink-200 border-t-ocean-600" />
      {label}
    </div>
  );
}

/* ------------------------------------------------------------------ money */
export function Money({ minor, currency = 'USD' }: { minor: number; currency?: string }) {
  const value = new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 100);
  return <span className="tabular-nums">{value}</span>;
}

/* --------------------------------------------------------------- date util */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function humanize(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
