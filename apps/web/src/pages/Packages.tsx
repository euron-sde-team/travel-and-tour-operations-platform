import { useEffect, useState } from 'react';
import { api, formatMoney, type Package } from '../api';
import { Badge, EmptyState, Notice, Skeleton, statusTone } from '../components/ui';
import { useAuth } from '../auth';

export default function Packages({ onSelect }: { onSelect: (p: Package) => void }) {
  const { user } = useAuth();
  const [packages, setPackages] = useState<Package[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [broken, setBroken] = useState<Set<string>>(new Set());

  useEffect(() => {
    api.get<{ packages: Package[] }>('/packages')
      .then(({ packages }) => setPackages(packages))
      .catch(setError);
  }, []);

  if (error) return <Notice error={error} />;

  if (!packages) {
    return (
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading packages">
        {[0, 1, 2].map((i) => (
          <div key={i} className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-card">
            <Skeleton className="h-48 w-full rounded-none" />
            <div className="space-y-3 p-5">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-11 w-full rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (packages.length === 0) return <EmptyState title="No packages yet" hint="Create your first tour package to get started." />;

  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {packages.map((p, i) => {
        const hasImage = Boolean(p.image_url) && !broken.has(p.id);
        return (
          <article
            key={p.id}
            className="group flex animate-fade-up flex-col overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-lift"
            style={{ animationDelay: `${Math.min(i, 5) * 40}ms` }}
          >
            <div className="relative h-48 overflow-hidden bg-ocean-900">
              {hasImage ? (
                <img
                  src={p.image_url!}
                  alt=""
                  loading="lazy"
                  onError={() => setBroken((s) => new Set(s).add(p.id))}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="grid h-full place-items-center bg-gradient-to-br from-ocean-700 via-ocean-900 to-ink-950">
                  <span className="font-display text-3xl font-semibold text-ocean-200/80">{p.title.charAt(0)}</span>
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink-950/45 via-transparent to-transparent" />
              <span className="absolute left-4 top-4 rounded-full bg-ink-950/55 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm ring-1 ring-inset ring-white/20">
                {p.duration_days} days
              </span>
              <span className="absolute bottom-4 right-4 rounded-full bg-amber-brand px-3 py-1 font-display text-base font-semibold tabular-nums text-ink-950 shadow-card">
                {formatMoney(p.base_price_minor, p.currency)}
              </span>
            </div>
            <div className="flex flex-1 flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-xl font-semibold leading-snug tracking-tight text-ink-950">{p.title}</h3>
                <Badge tone={statusTone(p.status)}>{p.status}</Badge>
              </div>
              <p className="mt-2 line-clamp-2 text-[15px] leading-relaxed text-ink-600">{p.description}</p>
              <p className="mt-3 text-sm text-ink-500">
                From <strong className="font-semibold tabular-nums text-ink-900">{formatMoney(p.base_price_minor, p.currency)}</strong> per traveller
              </p>
              {user && user.role !== 'traveller' && (
                <button
                  type="button"
                  onClick={() => onSelect(p)}
                  className="mt-auto inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-ocean-600 px-4 py-2.5 text-sm font-semibold text-white transition duration-150 hover:bg-ocean-700 active:scale-[0.98] sm:mt-5"
                >
                  Create quotation
                  <span aria-hidden="true">→</span>
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
