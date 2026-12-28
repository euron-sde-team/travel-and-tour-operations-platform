import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth';
import { Field, PrimaryButton, Notice, Card } from '../components/ui';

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
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Wanderlust Travels</h1>
        <p className="mt-1 text-sm text-slate-500">Travel &amp; Tour Operations Platform</p>
      </div>
      <Card className="p-6">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
          <Field label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          <Notice error={error} />
          <PrimaryButton type="submit" disabled={busy} className="w-full">{busy ? 'Signing in…' : 'Sign in'}</PrimaryButton>
        </form>
      </Card>
      <Card className="mt-4 p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Demo accounts (after seeding)</p>
        <ul className="space-y-1 text-sm">
          {DEMO.map(([e, p, role]) => (
            <li key={e}>
              <button type="button" className="text-left hover:underline" onClick={() => { setEmail(e); setPassword(p); }}>
                <span className="font-medium">{role}</span> — {e} / {p}
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
