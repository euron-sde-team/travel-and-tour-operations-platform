import { useEffect, useState } from 'react';
import { useAuth } from './auth';
import { api, type Booking, type Quotation } from './api';
import Login from './pages/Login';
import Packages from './pages/Packages';
import Bookings from './pages/Bookings';
import BookingDetail from './pages/BookingDetail';
import Departures from './pages/Departures';
import Finance from './pages/Finance';
import TravellerPortal from './pages/TravellerPortal';
import QuoteWizard, { QuotationCard } from './pages/QuoteWizard';
import { EmptyState, Icon, PageHeading, Spinner } from './components/ui';

type View = 'packages' | 'quotations' | 'bookings' | 'departures' | 'finance' | 'traveller';

export default function App() {
  const { user, loading, logout } = useAuth();
  const [view, setView] = useState<View>('packages');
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

  const nav: Array<[View, string, string, boolean]> = [
    ['packages', 'Packages', 'packages', !isTraveller],
    ['quotations', 'Quotations', 'quote', canQuote],
    ['bookings', 'Bookings', 'bookings', !isTraveller],
    ['departures', 'Departures', 'departures', !isTraveller],
    ['finance', 'Finance', 'finance', canFinance],
    ['traveller', 'My trips', 'trips', isTraveller],
  ];
  const visibleNav = nav.filter(([, , , show]) => show);
  const go = (v: View) => { setView(v); setSelectedBooking(null); setWizardPackageId(null); };
  const initials = user.display_name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className="min-h-screen lg:pl-64">
      {/* Sidebar — desktop */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col bg-ocean-950 text-white lg:flex">
        <div className="border-b border-white/10 px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-brand text-ink-950"><Icon name="plane" className="h-5 w-5" /></span>
            <div className="min-w-0">
              <p className="font-display text-lg font-semibold leading-tight tracking-tight">Wanderlust Travels</p>
              <p className="truncate text-xs text-ocean-200">Travel &amp; Tour Operations</p>
            </div>
          </div>
        </div>
        <nav aria-label="Primary" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNav.map(([v, label, icon]) => (
            <button
              key={v}
              type="button"
              onClick={() => go(v)}
              aria-current={view === v ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition duration-150 ${
                view === v ? 'bg-ocean-800 text-white ring-1 ring-inset ring-ocean-700' : 'text-ocean-100 hover:bg-ocean-900 hover:text-white'
              }`}
            >
              <Icon name={icon} className="h-5 w-5 shrink-0" />
              {label}
              {view === v && <span className="ml-auto h-2 w-2 rounded-full bg-amber-brand" aria-hidden="true" />}
            </button>
          ))}
        </nav>
        <div className="border-t border-white/10 px-4 py-4">
          <div className="flex items-center gap-3 rounded-lg px-1 py-1">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ocean-700 text-sm font-semibold ring-1 ring-inset ring-ocean-600">{initials}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{user.display_name}</span>
              <span className="block truncate text-xs capitalize text-ocean-200">{user.role.replace('_', ' ')}</span>
            </span>
            <button type="button" onClick={() => void logout()} aria-label="Sign out" className="shrink-0 rounded-lg p-2 text-ocean-200 transition hover:bg-ocean-900 hover:text-white">
              <Icon name="logout" className="h-5 w-5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Top bar — mobile / tablet */}
      <header className="sticky top-0 z-20 border-b border-ink-100 bg-sand-50/90 backdrop-blur lg:hidden">
        <div className="flex items-center gap-3 px-4 py-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-ocean-950 text-amber-brand"><Icon name="plane" className="h-4.5 w-4.5" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-base font-semibold leading-tight tracking-tight text-ink-950">Wanderlust Travels</p>
            <p className="text-xs text-ink-500">{user.display_name} · <span className="capitalize">{user.role.replace('_', ' ')}</span></p>
          </div>
          <button type="button" onClick={() => void logout()} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 text-sm font-semibold text-ink-700">
            <Icon name="logout" className="h-4 w-4" /> Sign out
          </button>
        </div>
        <nav aria-label="Primary" className="flex gap-1 overflow-x-auto px-3 pb-2.5">
          {visibleNav.map(([v, label, icon]) => (
            <button
              key={v}
              type="button"
              onClick={() => go(v)}
              aria-current={view === v ? 'page' : undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition ${
                view === v ? 'bg-ocean-600 text-white' : 'border border-ink-200 bg-white text-ink-600'
              }`}
            >
              <Icon name={icon} className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        {view === 'packages' && (
          <div className="animate-fade-up">
            {wizardPackageId ? (
              <QuoteWizard packageId={wizardPackageId} onClose={() => setWizardPackageId(null)} />
            ) : (
              <>
                <div className="mb-6">
                  <PageHeading
                    title="Tour packages"
                    subtitle="Browse published tours, then open one to build a customer quotation."
                  />
                </div>
                <Packages onSelect={(p) => setWizardPackageId(p.id)} />
              </>
            )}
          </div>
        )}

        {view === 'quotations' && (
          <div className="space-y-4 animate-fade-up">
            <PageHeading title="Quotations" subtitle="Drafts, sent proposals and accepted quotes awaiting conversion." />
            {quotations === null ? <Spinner /> : quotations.length === 0
              ? <EmptyState title="No quotations yet" hint="Open a tour package to create your first customer quotation." />
              : quotations.map((q) => <QuotationCard key={q.id} quotation={q} onChanged={() => setQuotations(null)} />)}
          </div>
        )}

        {view === 'bookings' && (
          <div className="animate-fade-up">
            {selectedBooking
              ? <BookingDetail booking={selectedBooking} onBack={() => setSelectedBooking(null)} />
              : <Bookings onOpen={setSelectedBooking} />}
          </div>
        )}

        {view === 'departures' && <div className="animate-fade-up"><Departures /></div>}
        {view === 'finance' && <div className="animate-fade-up"><Finance /></div>}
        {view === 'traveller' && <div className="animate-fade-up"><TravellerPortal /></div>}
      </main>
    </div>
  );
}
