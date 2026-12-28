import { useEffect, useState } from 'react';
import { api, formatMoney } from '../api';
import { Card, EmptyState, Notice, PageHeading, Skeleton, StatCard, humanize, statusTone } from '../components/ui';
import { Badge } from '../components/ui';

export default function Finance() {
  const [summary, setSummary] = useState<any>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api.get<{ summary: any }>('/finance/summary')
      .then(({ summary }) => setSummary(summary))
      .catch(setError);
  }, []);

  if (error) return <Notice error={error} />;

  if (!summary) {
    return (
      <div className="space-y-6">
        <PageHeading title="Finance" subtitle="Collections, outstanding balances and refunds across all bookings." />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>
      </div>
    );
  }

  const gross = summary.gross_bookings_minor ?? 0;
  const collected = summary.collected_minor ?? 0;
  const collectionRate = gross > 0 ? Math.round((collected / gross) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeading title="Finance" subtitle="Collections, outstanding balances and refunds across all bookings." />

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Gross bookings" value={formatMoney(gross)} hint="All confirmed trip value" icon="bookings" />
        <StatCard label="Collected" value={formatMoney(collected)} hint={`${collectionRate}% of gross collected`} icon="money" />
        <StatCard label="Outstanding" value={formatMoney(summary.outstanding_minor ?? 0)} hint="Still to be collected" icon="calendar" />
        <StatCard label="Refunded" value={formatMoney(summary.refunded_minor ?? 0)} hint="Cancellation refunds paid" icon="x" />
      </div>

      {summary.by_status && (
        <Card className="p-6">
          <h3 className="font-display text-lg font-semibold text-ink-950">Bookings by status</h3>
          <ul className="mt-4 divide-y divide-ink-100">
            {Object.entries(summary.by_status as Record<string, number>).map(([status, count]) => (
              <li key={status} className="flex items-center justify-between gap-4 py-3">
                <Badge tone={statusTone(status)}>{humanize(status)}</Badge>
                <span className="tabular-nums font-semibold text-ink-900">{count}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {summary.recent_payments?.length === 0 && <EmptyState title="No payments yet" hint="Payments recorded against bookings will appear here." />}
    </div>
  );
}
