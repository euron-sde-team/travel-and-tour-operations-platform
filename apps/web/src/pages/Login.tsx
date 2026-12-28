import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth';
import { Field, PrimaryButton, Notice, Icon } from '../components/ui';

const DEMO = [
  ['owner@wanderlust.local', 'Owner@12345', 'Agency owner'],
  ['consultant@wanderlust.local', 'Consult@123', 'Consultant'],
  ['ops@wanderlust.local', 'Ops@123456', 'Operations'],
  ['finance@wanderlust.local', 'Finance@123', 'Finance'],
  ['traveller@example.com', 'Traveller@123', 'Traveller'],
];

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_520px]">
      {/* Brand panel */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-ocean-950 px-12 py-10 text-white lg:flex">
        <div className="relative z-10 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-amber-brand text-ink-950"><Icon name="plane" /></span>
          <div>
            <p className="font-display text-xl font-semibold tracking-tight">Wanderlust Travels</p>
            <p className="text-xs text-ocean-200">Travel &amp; Tour Operations</p>
          </div>
        </div>
        <div className="relative z-10 max-w-lg">
          <p className="font-display text-5xl font-semibold leading-[1.08] tracking-tight">
            Every journey, <span className="text-amber-brand">run like clockwork.</span>
          </p>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-ocean-100">
            Packages, quotations, capacity-locked bookings, supplier services and payments — one calm workspace for your agency team.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-ocean-100">
            {['Capacity is locked at the database — never oversell a seat', 'Prices freeze into a snapshot when a quote is accepted', 'Supplier confirmations tracked independently of booking status'].map((line) => (
              <li key={line} className="flex items-start gap-2.5"><Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-amber-brand" /><span>{line}</span></li>
            ))}
          </ul>
        </div>
        <p className="relative z-10 text-xs text-ocean-300">Local-first · Postgres · No third-party APIs</p>
        {/* Decorative horizon rings */}
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-24 h-[480px] w-[480px] rounded-full border border-ocean-700/60" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -right-8 h-[340px] w-[340px] rounded-full border border-ocean-600/50" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-8 right-8 h-[200px] w-[200px] rounded-full bg-amber-brand/10" />
      </section>

      {/* Form panel */}
      <main className="flex flex-col justify-center px-4 py-10 sm:px-8 lg:px-12">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-ocean-950 text-amber-brand"><Icon name="plane" /></span>
              <div>
                <p className="font-display text-lg font-semibold tracking-tight text-ink-950">Wanderlust Travels</p>
                <p className="text-xs text-ink-500">Travel &amp; Tour Operations Platform</p>
              </div>
            </div>
          </div>

          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink-950">Welcome back</h1>
          <p className="mt-1 text-[15px] text-ink-500">Sign in to run today's departures.</p>

          <form onSubmit={submit} className="mt-8 space-y-4">
            <Field label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" placeholder="owner@wanderlust.local" />
            <Field label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="••••••••" />
            <Notice error={error} />
            <PrimaryButton type="submit" disabled={busy} className="w-full">{busy ? 'Signing in…' : 'Sign in'}</PrimaryButton>
          </form>

          <div className="mt-10">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-ink-500">Demo accounts · after seeding</p>
            <div className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white shadow-card">
              {DEMO.map(([e, p, role]) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => { setEmail(e); setPassword(p); }}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-ocean-50"
                >
                  <span>
                    <span className="block text-sm font-semibold text-ink-900">{role}</span>
                    <span className="block text-xs text-ink-500">{e}</span>
                  </span>
                  <span className="text-xs font-medium text-ocean-700">{p}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
