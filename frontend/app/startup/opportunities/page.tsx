'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import {
  api,
  ApiError,
  type OpportunityCategory,
  type PublicOpportunityRead,
  type StartupStage,
} from '@/lib/api/client';
import {
  OPPORTUNITY_CATEGORIES,
  OPPORTUNITY_STAGES,
  categoryLabel,
  fmtDeadline,
  stagesLabel,
  verificationLabel,
} from '@/components/ui/OpportunityFields';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  Drawer,
  EmptyState,
  FilterChips,
  Icon,
  PageHeader,
  SearchPill,
  SkeletonRow,
  StatCard,
  ToastProvider,
} from '@/components/ui/index';
import { StartupOpportunitiesSkeletonContent } from './loading';

const PAGE_LIMIT = 50;

export default function StartupOpportunitiesPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<StartupOpportunitiesSkeletonContent />}>
        <StartupOpportunitiesContent />
      </Suspense>
    </ToastProvider>
  );
}

function StartupOpportunitiesContent() {
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [stage, setStage] = useState<string>('all');
  const [includeExpired, setIncludeExpired] = useState(false);

  const [items, setItems] = useState<PublicOpportunityRead[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState<PublicOpportunityRead | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setQuery(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError('');
      try {
        const page = await api.opportunities.list(
          {
            q: query || undefined,
            category: category === 'all' ? undefined : (category as OpportunityCategory),
            stage: stage === 'all' ? undefined : (stage as StartupStage),
            include_expired: includeExpired || undefined,
            limit: PAGE_LIMIT,
          },
          signal
        );
        setItems(page.items);
        setTotal(page.total);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError(err instanceof ApiError ? err.message : 'Could not load opportunities.');
      } finally {
        setLoading(false);
      }
    },
    [query, category, stage, includeExpired]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const openDetail = async (opp: PublicOpportunityRead) => {
    setSelected(opp);
    setDetailLoading(true);
    try {
      const fresh = await api.opportunities.get(opp.id);
      setSelected(fresh);
    } catch {
      // Keep the list item preview if detail refresh fails silently.
    } finally {
      setDetailLoading(false);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setQuery('');
    setCategory('all');
    setStage('all');
    setIncludeExpired(false);
  };

  const hasFilters = Boolean(query || category !== 'all' || stage !== 'all' || includeExpired);
  const govCount = items.filter(
    (o) => o.verification_source === 'government' || o.verification_source === 'dpiit'
  ).length;
  const openDeadlines = items.filter((o) => !o.is_expired && o.deadline).length;

  return (
    <AppShell role="startup">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Startup', href: '/startup/dashboard' },
            { label: 'Funding & Growth' },
            { label: 'Opportunities' },
          ]}
          title="Grants, accelerators & funds"
          subtitle="Curated government grants, incubators, accelerators, and non-dilutive programmes for your stage."
          actions={
            <SearchPill
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search grants, providers, refs…"
              aria-label="Search opportunities"
            />
          }
        />

        <div className="fm-row">
          <div className="fm-col-4">
            <StatCard
              label="Available Opportunities"
              value={loading && items.length === 0 ? '—' : total}
              icon="hires"
              hint="Published & active listings"
            />
          </div>
          <div className="fm-col-4">
            <StatCard
              label="Govt & DPIIT Verified"
              value={loading && items.length === 0 ? '—' : govCount}
              icon="trust"
              hint="Official public schemes"
            />
          </div>
          <div className="fm-col-4">
            <StatCard
              label="Active Deadlines"
              value={loading && items.length === 0 ? '—' : openDeadlines}
              icon="calendar"
              hint="Open for applications"
            />
          </div>
        </div>

        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <FilterChips
                options={[
                  { value: 'all', label: 'All categories' },
                  ...OPPORTUNITY_CATEGORIES.map((c) => ({ value: c.value, label: c.label })),
                ]}
                value={category}
                onChange={setCategory}
                ariaLabel="Filter by opportunity category"
              />
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <FilterChips
                options={[
                  { value: 'all', label: 'All stages' },
                  ...OPPORTUNITY_STAGES.map((s) => ({ value: s.value, label: s.label })),
                ]}
                value={stage}
                onChange={setStage}
                ariaLabel="Filter by startup stage"
              />
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--fm-muted)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={includeExpired}
                  onChange={(e) => setIncludeExpired(e.target.checked)}
                />
                Show past-deadline listings
              </label>
            </div>
          </div>
        </Card>

        {loading ? (
          <div className="fm-row">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="fm-col-6">
                <Card>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <SkeletonRow />
                    <SkeletonRow />
                  </div>
                </Card>
              </div>
            ))}
          </div>
        ) : error ? (
          <Banner
            action={
              <Button variant="sm" onClick={() => void load()}>
                Retry
              </Button>
            }
          >
            {error}
          </Banner>
        ) : items.length === 0 ? (
          <Card>
            <EmptyState
              icon="hires"
              title={hasFilters ? 'No opportunities match your filters' : 'No published opportunities yet'}
              description={
                hasFilters
                  ? 'Try clearing your category, stage, or search filters to view all active programmes.'
                  : 'New grants, accelerators, and seed programmes published by the Forma team will appear here.'
              }
              actionLabel={hasFilters ? 'Reset filters' : undefined}
              onAction={hasFilters ? resetFilters : undefined}
            />
          </Card>
        ) : (
          <div className="fm-row">
            {items.map((opp) => (
              <div key={opp.id} className="fm-col-6">
                <Card style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Badge variant="soft">{categoryLabel(opp.category)}</Badge>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Badge variant="neutral">{verificationLabel(opp.verification_source)}</Badge>
                      {opp.is_expired && <Badge variant="warn">Deadline passed</Badge>}
                    </div>
                  </div>

                  <div style={{ flex: 1 }}>
                    <h2 style={{ margin: '4px 0 0', fontSize: 16, fontWeight: 700, color: 'var(--fm-ink)' }}>
                      {opp.name}
                    </h2>
                    <p style={{ margin: '4px 0 0', fontSize: 12, fontWeight: 600, color: 'var(--fm-muted)' }}>
                      {opp.provider || 'Ecosystem Partner'} · {opp.reference}
                    </p>
                    <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--fm-ink)', lineHeight: 1.5 }}>
                      {opp.support_summary}
                    </p>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      paddingTop: 12,
                      borderTop: '1px solid var(--fm-border)',
                    }}
                  >
                    <div style={{ fontSize: 12, color: 'var(--fm-muted)' }}>
                      <div>Stages: {stagesLabel(opp.stages)}</div>
                      <div>Deadline: {fmtDeadline(opp.deadline)}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Button variant="light" onClick={() => void openDetail(opp)}>
                        <span>Details</span>
                        <Icon name="next" size={14} />
                      </Button>
                      {opp.url && !opp.is_expired && (
                        <a href={opp.url} target="_blank" rel="noopener noreferrer">
                          <Button variant="primary">
                            <span>Apply</span>
                            <Icon name="openElsewhere" size={14} />
                          </Button>
                        </a>
                      )}
                    </div>
                  </div>
                </Card>
              </div>
            ))}
          </div>
        )}
      </div>

      <Drawer
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected?.name ?? 'Opportunity details'}
        description={selected ? `${categoryLabel(selected.category)} · ${selected.reference}` : undefined}
        footer={
          selected ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 8 }}>
              <Button variant="ghost" onClick={() => setSelected(null)}>
                Close
              </Button>
              {selected.url && (
                <a href={selected.url} target="_blank" rel="noopener noreferrer">
                  <Button variant="primary">
                    <span>Open official portal</span>
                    <Icon name="openElsewhere" size={14} />
                  </Button>
                </a>
              )}
            </div>
          ) : null
        }
      >
        {selected && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 13 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <Badge variant="soft">{verificationLabel(selected.verification_source)}</Badge>
              {selected.is_expired && <Badge variant="warn">Deadline passed</Badge>}
              {detailLoading && <Badge variant="neutral">Refreshing…</Badge>}
            </div>

            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--fm-muted)' }}>
                Support &amp; Grant
              </div>
              <div style={{ marginTop: 4, fontWeight: 600, color: 'var(--fm-ink)' }}>
                {selected.support_summary}
              </div>
              {selected.grant_amount != null && (
                <div style={{ marginTop: 2, fontSize: 12, color: 'var(--fm-muted)' }}>
                  Up to {selected.currency} {Number(selected.grant_amount).toLocaleString('en-IN')}
                </div>
              )}
            </div>

            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, padding: '12px 0', borderTop: '1px solid var(--fm-border)', borderBottom: '1px solid var(--fm-border)' }}>
              <div>
                <dt style={{ fontSize: 11, color: 'var(--fm-muted)' }}>Provider</dt>
                <dd style={{ margin: '2px 0 0', fontWeight: 600 }}>{selected.provider || '—'}</dd>
              </div>
              <div>
                <dt style={{ fontSize: 11, color: 'var(--fm-muted)' }}>Deadline</dt>
                <dd style={{ margin: '2px 0 0', fontWeight: 600 }}>{fmtDeadline(selected.deadline)}</dd>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <dt style={{ fontSize: 11, color: 'var(--fm-muted)' }}>Eligible stages</dt>
                <dd style={{ margin: '2px 0 0', fontWeight: 600 }}>{stagesLabel(selected.stages)}</dd>
              </div>
            </dl>

            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--fm-muted)' }}>
                Programme overview
              </div>
              <p style={{ margin: '6px 0 0', lineHeight: 1.6, color: 'var(--fm-ink)' }}>
                {selected.description || 'No additional description provided.'}
              </p>
            </div>
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}
