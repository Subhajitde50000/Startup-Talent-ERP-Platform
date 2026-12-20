'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api, ApiError, type UserReportReceipt } from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import type { FormaRole } from '@/components/ui/AppShell';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  PageHeader,
  SkeletonCard,
} from '@/components/ui/index';

const STATUS_BADGE: Record<string, 'soft' | 'warn' | 'neutral'> = {
  open: 'warn',
  triaged: 'warn',
  in_review: 'warn',
  awaiting_info: 'warn',
  escalated: 'warn',
  resolved: 'soft',
  closed: 'neutral',
};

function formatLabel(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function reportRef(id: string): string {
  return `REP-${id.slice(0, 8).toUpperCase()}`;
}

export default function MyReportsPage() {
  const { user } = useAuth() as { user: { primary_role?: string } | null };
  const role = (user?.primary_role || 'startup') as FormaRole;

  const [items, setItems] = useState<UserReportReceipt[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const loadPage = useCallback(async (cursor?: string | null) => {
    const isMore = Boolean(cursor);
    if (isMore) setLoadingMore(true);
    else setLoading(true);
    setError('');

    try {
      const page = await api.userReports.mine({
        ...(cursor ? { cursor } : {}),
        limit: 20,
      });
      setItems((prev) => (isMore ? [...prev, ...(page.items || [])] : page.items || []));
      setNextCursor(page.next_cursor || null);
      setHasMore(Boolean(page.has_more));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your submitted reports.');
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    loadPage();
  }, [loadPage]);

  return (
    <AppShell role={role}>
      <div className="fm-page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Help & Support', href: '/help' },
            { label: 'My Reports' },
          ]}
          title="My Submitted Reports"
          subtitle="Track Trust & Safety reports you have submitted across Forma. Internal review notes remain private."
          actions={
            <Link href="/help" className="fm-btn fm-btn--ghost">
              Help Center
            </Link>
          }
        />

        {error && (
          <Banner
            action={
              <Button variant="ghost" className="fm-btn--sm" onClick={() => loadPage()}>
                Retry
              </Button>
            }
          >
            <strong>Could not load reports:</strong> {error}
          </Banner>
        )}

        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : items.length === 0 && !error ? (
          <Card>
            <EmptyState
              icon="trust"
              title="No reports submitted yet"
              description="When you report a user, organization, job posting, review, post, or comment, your receipt appears here."
              actionLabel="Go to Help Center"
              actionHref="/help"
            />
          </Card>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {items.map((r) => (
              <Card key={r.id}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontFamily: 'monospace', fontSize: 13 }}>{reportRef(r.id)}</strong>
                      <Badge variant="neutral">{formatLabel(r.target_type)}</Badge>
                      <Badge variant="neutral">{formatLabel(r.category)}</Badge>
                    </div>
                    <span className="fm-muted" style={{ fontSize: 12 }}>
                      Submitted {new Date(r.created_at).toLocaleString()}
                    </span>
                  </div>
                  <Badge variant={STATUS_BADGE[r.status] || 'neutral'}>
                    {formatLabel(r.status)}
                  </Badge>
                </div>
              </Card>
            ))}

            {hasMore && nextCursor && (
              <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4 }}>
                <Button
                  variant="ghost"
                  disabled={loadingMore}
                  onClick={() => loadPage(nextCursor)}
                >
                  {loadingMore ? 'Loading…' : 'Load more'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
