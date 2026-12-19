'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { api, ApiError } from '@/lib/api/client';
import {
  AppShell,
  Badge,
  Banner,
  Card,
  EmptyState,
  PageHeader,
  ToastProvider,
} from '@/components/ui/index';
import { InvestorCompareSkeleton } from './loading';

const PIPELINE_STAGE_LABELS: Record<string, string> = {
  interested: 'Interested',
  intro: 'Intro',
  meeting: 'Meeting',
  data_room: 'Data room',
  diligence: 'Diligence',
  offer: 'Offer',
  committed: 'Committed',
};

function stageLabel(stage: string): string {
  return PIPELINE_STAGE_LABELS[stage] || stage;
}

function formatMoney(value: unknown, currency = 'INR'): string {
  if (value === null || value === undefined || value === '') return '—';
  const num = Number(value);
  if (Number.isNaN(num)) return '—';
  const sym = currency === 'INR' ? '₹' : `${currency} `;
  if (num >= 1e7) return `${sym}${(num / 1e7).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  if (num >= 1e5) return `${sym}${(num / 1e5).toFixed(2).replace(/\.?0+$/, '')} L`;
  return `${sym}${num.toLocaleString('en-IN')}`;
}

function InvestorCompareContent() {
  const { user } = useAuth() as { user: { id?: string; display_name?: string | null; avatar_url?: string | null } | null };
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [deals, setDeals] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setPhase('loading');
      setError('');
      try {
        const page = await api.investorDeals.list({ limit: 50 });
        if (cancelled) return;
        setDeals(page.items || []);
        setPhase('ready');
      } catch (err) {
        if (cancelled) return;
        setPhase('error');
        setError(err instanceof ApiError ? err.message : 'Could not load deals to compare.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, reload]);

  const comparison = deals.slice(0, 3);

  const row = (label: string, values: string[]) => [label, ...values];

  const rows = comparison.length
    ? [
        row('Sector', comparison.map((d) => d.startup_sector || '—')),
        row(
          'Readiness',
          comparison.map((d) =>
            d.startup_readiness_score != null ? `${d.startup_readiness_score}/100` : 'Not shared'
          )
        ),
        row(
          'Raise target',
          comparison.map((d) =>
            d.round_target != null ? formatMoney(d.round_target, d.round_currency) : '—'
          )
        ),
        row(
          'Ticket size',
          comparison.map((d) =>
            d.ticket_size != null ? formatMoney(d.ticket_size, d.currency) : '—'
          )
        ),
        row('Pipeline stage', comparison.map((d) => stageLabel(d.stage))),
        row(
          'Probability',
          comparison.map((d) => (d.probability != null ? `${d.probability}%` : '—'))
        ),
        row(
          'Last activity',
          comparison.map((d) =>
            d.last_activity_at ? new Date(d.last_activity_at).toLocaleDateString() : '—'
          )
        ),
      ]
    : [];

  return (
    <AppShell
      role="investor"
      userName={user?.display_name || undefined}
      userAvatarUrl={user?.avatar_url || undefined}
    >
      {phase === 'loading' ? (
        <InvestorCompareSkeleton />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
          <PageHeader
            breadcrumbs={[
              { label: 'Investor', href: '/investor/dashboard' },
              { label: 'Pipeline', href: '/investor/pipeline' },
              { label: 'Compare startups' },
            ]}
            title="Compare startups"
            subtitle="Review shared facts and readiness metrics side-by-side using the same objective criteria."
            actions={
              <Link href="/investor/pipeline" className="fm-btn fm-btn--ghost">
                Back to pipeline
              </Link>
            }
          />

          <Banner>
            These startups are at different stages and operate in different sectors. Metric comparability is subject to data disclosed by founders.
          </Banner>

          {phase === 'error' ? (
            <EmptyState
              icon="warning"
              title="Could not load deals to compare"
              description={error}
              actionLabel="Retry"
              onAction={() => setReload((n) => n + 1)}
            />
          ) : deals.length === 0 ? (
            <EmptyState
              icon="pipeline"
              title="Nothing to compare yet"
              description="Add startups to your pipeline from Discover, then compare the ones you are actively evaluating here."
              actionLabel="Go to Discover"
              actionHref="/investor/discover"
            />
          ) : (
            <Card variant="lg">
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', minWidth: 720, borderCollapse: 'collapse', textAlign: 'left', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--fm-border)', background: 'var(--fm-bg)' }}>
                      <th style={{ padding: '12px 10px', fontSize: 12, fontWeight: 600, color: 'var(--fm-muted)' }}>Criteria</th>
                      {comparison.map((d) => (
                        <th key={d.id} style={{ padding: '12px 10px', fontSize: 13, fontWeight: 700, color: 'var(--fm-ink)' }}>
                          <Link href={`/investor/startups/${d.startup_slug}`} style={{ color: 'var(--fm-ink)', textDecoration: 'none' }}>
                            {d.startup_name}
                          </Link>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r[0]} style={{ borderBottom: '1px solid var(--fm-border)' }}>
                        <th style={{ padding: '12px 10px', fontWeight: 600, color: 'var(--fm-muted)' }}>{r[0]}</th>
                        {r.slice(1).map((val, i) => (
                          <td key={i} style={{ padding: '12px 10px', color: 'var(--fm-ink)' }}>
                            {r[0] === 'Pipeline stage' ? <Badge variant="soft">{val}</Badge> : val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="fm-muted" style={{ margin: '14px 0 0', fontSize: 12 }}>
                Data shown only where startups explicitly opted in to share it with verified investors. Compares the {comparison.length} deal{comparison.length === 1 ? '' : 's'} with the most recent activity in your pipeline.
              </p>
            </Card>
          )}
        </div>
      )}
    </AppShell>
  );
}

export default function InvestorComparePage() {
  return (
    <ToastProvider>
      <Suspense fallback={<AppShell role="investor"><InvestorCompareSkeleton /></AppShell>}>
        <InvestorCompareContent />
      </Suspense>
    </ToastProvider>
  );
}
