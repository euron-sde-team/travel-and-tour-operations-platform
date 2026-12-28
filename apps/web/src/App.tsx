import { useEffect, useState } from 'react';
import { useAuth } from './auth';
import { api, type Package, type Booking, type Quotation } from './api';
import Login from './pages/Login';
import Packages from './pages/Packages';
import Bookings from './pages/Bookings';
import BookingDetail from './pages/BookingDetail';
import Departures from './pages/Departures';
import Finance from './pages/Finance';
import TravellerPortal from './pages/TravellerPortal';
import QuoteWizard, { QuotationCard } from './pages/QuoteWizard';
import { GhostButton, PrimaryButton, Spinner } from './components/ui';

type View = 'packages' | 'quotations' | 'bookings' | 'departures' | 'finance' | 'traveller';

export default function App() {
  const { user, loading, logout } = useAuth();
  const [view, setView] = useState<View>('packages');
  const [selectedPackage, setSelectedPackage] = useState<Package | null>(null);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [quotations, setQuotations] = useState<Quotation[] | null>(null);
  const [wizardPackageId, setWizardPackageId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    if (user.role === 'traveller') setView('traveller');
    else if (user.role === 'finance') setView('finance');
    else setView('packages');
  }, [user]);

  useEffect(() => {
    if (view !== 'quotations' || !user || user.role === 'traveller') return;
    api.get<{ quotations: Quotation[] }>('/quotations')
      .then(({ quotations }) => setQuotations(quotations))
      .catch(() => setQuotations([]));
  }, [view, user, wizardPackageId]);

  if (loading) return <Spinner label="Loading session…" />;
  if (!user) return <Login />;

  const isTraveller = user.role === 'traveller';
  const canQuote = ['admin', 'agency_owner', 'consultant'].includes(user.role);
  const canFinance = ['admin', 'agency_owner', 'finance'].includes(user.role);

  const nav: Array<[View, string, boolean]> = [
    ['packages', 'Packages', !isTraveller],
    ['quotations', 'Quotations', canQuote],
    ['bookings', 'Bookings', !isTraveller],
    ['departures', 'Departures', !isTraveller],
    ['finance', 'Finance', canFinance],
    ['traveller', 'My trips', isTraveller],
  ];

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <div>
            <p className="font-bold tracking-tight text-slate-900">Wanderlust Travels</p>
            <p className="text-xs text-slate-500">Travel &amp; Tour Operations</p>
          </div>
          <nav className="ml-4 flex flex-wrap gap-1">
            {nav.filter(([, , show]) => show).map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => { setView(v); setSelectedBooking(null); setWizardPackageId(null); }}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${view === v ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="text-sm text-slate-600">{user.display_name} <span className="text-slate-400">· {user.role.replace('_', ' ')}</span></span>
            <GhostButton type="button" onClick={() => void logout()}>Sign out</GhostButton>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {view === 'packages' && (
          <>
            <div className="mb-4 flex items-center justify-between">
              <h1 className="text-xl font-semibold">Tour packages</h1>
              {canQuote && selectedPackage && <PrimaryButton type="button" onClick={() => setWizardPackageId(selectedPackage.id)}>New quotation</PrimaryButton>}
            </div>
            {wizardPackageId ? (
              <QuoteWizard packageId={wizardPackageId} onClose={() => setWizardPackageId(null)} />
            ) : (
              <Packages onSelect={(p) => { setSelectedPackage(p); setWizardPackageId(p.id); }} />
            )}
          </>
        )}

        {view === 'quotations' && (
          <div className="space-y-4">
            <h1 className="text-xl font-semibold">Quotations</h1>
            {quotations === null ? <Spinner /> : quotations.length === 0
              ? <p className="text-sm text-slate-500">No quotations yet — open a package to create one.</p>
              : quotations.map((q) => <QuotationCard key={q.id} quotation={q} onChanged={() => setQuotations(null)} />)}
          </div>
        )}

        {view === 'bookings' && (selectedBooking
          ? <BookingDetail booking={selectedBooking} onBack={() => setSelectedBooking(null)} />
          : <Bookings onOpen={setSelectedBooking} />)}

        {view === 'departures' && <Departures />}
        {view === 'finance' && <Finance />}
        {view === 'traveller' && <TravellerPortal />}
      </main>
    </div>
  );
}
