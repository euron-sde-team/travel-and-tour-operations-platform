import { useEffect, useState } from 'react';
import { api, formatMoney, type Package } from '../api';
import { Card, EmptyState, Spinner, Badge, Notice } from '../components/ui';
import { useAuth } from '../auth';

const toneFor = (status: string) => (status === 'published' ? 'green' : status === 'draft' ? 'amber' : 'slate');

export default function Packages({ onSelect }: { onSelect: (p: Package) => void }) {
  const { user } = useAuth();
  const [packages, setPackages] = useState<Package[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api.get<{ packages: Package[] }>('/packages')
      .then(({ packages }) => setPackages(packages))
      .catch(setError);
  }, []);

  if (error) return <Notice error={error} />;
  if (!packages) return <Spinner />;
  if (packages.length === 0) return <EmptyState title="No packages yet" hint="Create your first tour package to get started." />;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {packages.map((p) => (
        <Card key={p.id} className="overflow-hidden">
          {p.image_url && <img src={p.image_url} alt={p.title} className="h-44 w-full object-cover" />}
          <div className="p-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-semibold text-slate-900">{p.title}</h3>
              <Badge tone={toneFor(p.status)}>{p.status}</Badge>
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-slate-600">{p.description}</p>
            <p className="mt-3 text-sm text-slate-500">{p.duration_days} days · from <strong className="text-slate-900">{formatMoney(p.base_price_minor, p.currency)}</strong></p>
            {user && user.role !== 'traveller' && (
              <button type="button" onClick={() => onSelect(p)} className="mt-4 text-sm font-medium text-blue-600 hover:underline">
                Open package →
              </button>
            )}
          </div>
        </Card>
      ))}
    </div>
  );
}
