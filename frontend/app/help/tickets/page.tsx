'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import type { FormaRole } from '@/components/ui/AppShell';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  FilterChips,
  Icon,
  PageHeader,
  SkeletonRow,
} from '@/components/ui/index';
import { SupportTicketsSkeletonContent } from './loading';

type TicketTabKey = 'all' | 'open' | 'pending' | 'resolved' | 'closed';

interface TicketSummary {
  id: string;
  ticket_number: string;
  subject: string;
  status: string;
  updated_at?: string;
  category?: { label?: string } | null;
}

interface TicketListResponse {
  items: TicketSummary[];
  total: number;
}

const TICKET_PAGE = 20;

const SHELL_ROLES = new Set<FormaRole>([
  'startup',
  'mentor',
  'investor',
  'employer',
  'jobseeker',
]);

const ROLE_LABELS: Record<string, string> = {
  startup: 'Startup',
  mentor: 'Mentor',
  investor: 'Investor',
  employer: 'Employer',
  jobseeker: 'Job seeker',
};

const STATUS_TEXT: Record<string, string> = {
  new: 'Received',
  open: 'In progress',
  pending: 'Waiting for you',
  on_hold: 'On hold',
  escalated: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

const TICKET_TABS: Array<{
  key: TicketTabKey;
  label: string;
  query: { open_only?: boolean; status?: 'pending' | 'resolved' | 'closed' };
}> = [
  { key: 'all', label: 'All', query: {} },
  { key: 'open', label: 'Open', query: { open_only: true } },
  { key: 'pending', label: 'Waiting for you', query: { status: 'pending' } },
  { key: 'resolved', label: 'Resolved', query: { status: 'resolved' } },
  { key: 'closed', label: 'Closed', query: { status: 'closed' } },
];

function fmtDateTime(value?: string): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function statusBadgeVariant(status: string): 'soft' | 'warn' | 'neutral' {
  if (status === 'resolved') return 'soft';
  if (status === 'pending' || status === 'escalated') return 'warn';
  return 'neutral';
}

function RoleShell({
  role,
  children,
}: {
  role?: string | null;
  children: React.ReactNode;
}) {
  if (role && SHELL_ROLES.has(role as FormaRole)) {
    return <AppShell role={role as FormaRole}>{children}</AppShell>;
  }
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-canvas, #FAF8F4)',
        color: 'var(--text-primary, #0F1B2D)',
        padding: '28px 16px 48px',
      }}
    >
      <main style={{ maxWidth: 1040, margin: '0 auto' }}>{children}</main>
    </div>
  );
}

function MyTicketsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading: authLoading } = useAuth() as unknown as {
    user: { primary_role?: string } | null;
    loading: boolean;
  };
  const userRole = user?.primary_role || null;

  useEffect(() => {
    if (!authLoading && !user) {
      const target = pathname || '/help/tickets';
      router.replace(`/login?next=${encodeURIComponent(target)}`);
    }
  }, [authLoading, pathname, router, user]);

  const [activeTab, setActiveTab] = useState<TicketTabKey>('all');
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<TicketListResponse | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const tabDef = TICKET_TABS.find((t) => t.key === activeTab) || TICKET_TABS[0];

  useEffect(() => {
    if (!user) return undefined;
    const controller = new AbortController();
    setError('');
    api.support
      .list({ ...tabDef.query, limit: TICKET_PAGE, offset }, controller.signal)
      .then((res) => setResult(res as TicketListResponse))
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Could not load your tickets.');
        }
      });
    return () => controller.abort();
  }, [offset, reloadKey, tabDef, user]);

  const selectTab = (key: string) => {
    setActiveTab(key as TicketTabKey);
    setOffset(0);
    setResult(null);
  };

  if (authLoading || !user) {
    return (
      <RoleShell role={userRole}>
        <SupportTicketsSkeletonContent />
      </RoleShell>
    );
  }

  return (
    <RoleShell role={userRole}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Help Center', href: '/help' },
            { label: 'My tickets' },
          ]}
          title="My support tickets"
          subtitle={
            userRole && ROLE_LABELS[userRole]
              ? `Track and reply to support requests for your ${ROLE_LABELS[userRole]} account.`
              : 'Track and reply to your support requests.'
          }
          actions={
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Link href="/help">
                <Button variant="light">Help articles</Button>
              </Link>
              <Link href="/help/tickets/new">
                <Button variant="primary">
                  <Icon name="add" size={14} />
                  <span>Raise a ticket</span>
                </Button>
              </Link>
            </div>
          }
        />

        {/* Status Filter Tabs */}
        <div>
          <FilterChips
            options={TICKET_TABS.map((t) => ({ value: t.key, label: t.label }))}
            value={activeTab}
            onChange={selectTab}
            ariaLabel="Ticket status filters"
          />
        </div>

        {/* Tickets List */}
        {error ? (
          <Banner
            action={
              <Button variant="sm" onClick={() => setReloadKey((k) => k + 1)}>
                Retry
              </Button>
            }
          >
            {error}
          </Banner>
        ) : !result ? (
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </div>
          </Card>
        ) : result.items.length === 0 ? (
          <Card>
            <EmptyState
              icon="help"
              title={activeTab === 'all' ? 'You have no support tickets' : 'No tickets in this status'}
              description="Use Raise a ticket if you need help from our support team."
              actionLabel="Raise a ticket"
              actionHref="/help/tickets/new"
            />
          </Card>
        ) : (
          <Card>
            <h2 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
              My tickets
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {result.items.map((t) => (
                <Link
                  key={t.id}
                  href={`/help/tickets/${t.id}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: 12,
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border-subtle)',
                    textDecoration: 'none',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      <Badge variant="neutral">{t.ticket_number}</Badge>
                      <Badge variant={statusBadgeVariant(t.status)}>
                        {STATUS_TEXT[t.status] || t.status}
                      </Badge>
                    </div>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: 'var(--text-primary)',
                        marginTop: 6,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {t.subject}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      {t.category?.label ? `${t.category.label} · ` : ''}
                      Updated {fmtDateTime(t.updated_at)}
                    </div>
                  </div>
                  <Icon name="chevronRight" size={16} />
                </Link>
              ))}
            </div>

            {result.total > TICKET_PAGE && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginTop: 14,
                  paddingTop: 12,
                  borderTop: '1px solid var(--border-subtle)',
                  fontSize: 12,
                  color: 'var(--text-muted)',
                }}
              >
                <span>
                  {offset + 1}–{offset + result.items.length} of {result.total}
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Button
                    variant="sm"
                    disabled={offset === 0}
                    onClick={() => setOffset(Math.max(0, offset - TICKET_PAGE))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="sm"
                    disabled={offset + result.items.length >= result.total}
                    onClick={() => setOffset(offset + TICKET_PAGE)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </Card>
        )}
      </div>
    </RoleShell>
  );
}

export default function SupportTicketsPage() {
  return (
    <Suspense fallback={<SupportTicketsSkeletonContent />}>
      <MyTicketsContent />
    </Suspense>
  );
}
