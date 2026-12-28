import { useEffect, useState } from 'react';
import { api, formatMoney } from '../api';
import { Card, EmptyState, Notice, Spinner } from '../components/ui';

export default function Finance() {
  const [summary, setSummary] = useState<any>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api.get<{ summary: any }>('/finance/summary')
      .then(({ summary }) => setSummary(summary))
      .catch(setError);
  }, []);

  if (error) return <Notice error={error} />;
  if (!summary) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4"><p className="text-xs uppercase tracking-wide text-slate-500">Gross bookings</p><p className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(summary.gross_bookings_minor ?? 0)}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase tracking-wide text-slate-500">Collected</p><p className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(summary.collected_minor ?? 0)}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase tracking-wide text-slate-500">Outstanding</p><p className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(summary.outstanding_minor ?? 0)}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase tracking-wide text-slate-500">Refunded</p><p className="mt-1 text-xl font-semibold tabular-nums">{formatMoney(summary.refunded_minor ?? 0)}</p></Card>
      </div>
      {summary.by_status && (
        <Card className="p-5">
          <h3 className="font-semibold">Bookings by status</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {Object.entries(summary.by_status as Record<string, number>).map(([status, count]) => (
              <li key={status} className="flex justify-between"><span className="capitalize">{status.replace('_', ' ')}</span><span className="tabular-nums">{count}</span></li>
            ))}
          </ul>
        </Card>
      )}
      {summary.recent_payments?.length === 0 && <EmptyState title="No payments yet" hint="Payments recorded against bookings will appear here." />}
    </div>
  );
}
