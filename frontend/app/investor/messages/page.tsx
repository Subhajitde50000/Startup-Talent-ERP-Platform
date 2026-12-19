'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import {
  AppShell,
  Banner,
  Card,
  EmptyState,
  PageHeader,
  SearchPill,
  Tabs,
  ToastProvider,
} from '@/components/ui/index';
import { InvestorMessagesSkeleton } from './loading';

const MESSAGE_TABS = ['All', 'Startups', 'Offers', 'Team', 'Unread'];

const TAB_CONFIG: Record<string, { title: string; description: string; actionLabel: string; actionHref: string }> = {
  All: {
    title: 'No deal conversations yet',
    description: 'Request an intro from Discover or open a deal in your pipeline to start messaging founders.',
    actionLabel: 'Discover startups',
    actionHref: '/investor/discover',
  },
  Startups: {
    title: 'No founder threads yet',
    description: 'Conversations with startup founders and co-founders will appear here.',
    actionLabel: 'Discover startups',
    actionHref: '/investor/discover',
  },
  Offers: {
    title: 'No term sheet threads yet',
    description: 'Discussions linked to formal offers and term sheets will appear here.',
    actionLabel: 'View pipeline',
    actionHref: '/investor/pipeline',
  },
  Team: {
    title: 'No team conversations yet',
    description: 'Internal deal notes and partner discussions will appear here.',
    actionLabel: 'Open pipeline',
    actionHref: '/investor/pipeline',
  },
  Unread: {
    title: 'No unread messages',
    description: 'You are caught up across all founder, offer, and team threads.',
    actionLabel: 'View pipeline',
    actionHref: '/investor/pipeline',
  },
};

function InvestorMessagesContent() {
  const { user } = useAuth() as { user: { display_name?: string | null; avatar_url?: string | null } | null };
  const [tab, setTab] = useState('All');
  const [query, setQuery] = useState('');

  return (
    <AppShell
      role="investor"
      userName={user?.display_name || undefined}
      userAvatarUrl={user?.avatar_url || undefined}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Investor', href: '/investor/dashboard' },
            { label: 'Deal conversations' },
          ]}
          title="Deal conversations"
          subtitle="Secure, audited messaging with founders, co-investors, and syndicates."
          actions={
            <Link href="/investor/pipeline" className="fm-btn fm-btn--ghost">
              View pipeline
            </Link>
          }
        />

        <Banner>
          Deal communications are encrypted and audited for NDA and regulatory recordkeeping. Never transmit bank wire details over chat.
        </Banner>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <SearchPill
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations"
          />
        </div>

        <Tabs
          value={tab}
          onValueChange={setTab}
          items={MESSAGE_TABS.map((t) => {
            const cfg = TAB_CONFIG[t] || TAB_CONFIG.All;
            return {
              value: t,
              label: t,
              content: (
                <Card variant="lg">
                  <EmptyState
                    icon="message"
                    title={query.trim() ? `No matches for "${query.trim()}"` : cfg.title}
                    description={
                      query.trim()
                        ? 'Try another search term or switch conversation filters.'
                        : cfg.description
                    }
                    actionLabel={query.trim() ? 'Clear search' : cfg.actionLabel}
                    actionHref={query.trim() ? undefined : cfg.actionHref}
                    onAction={query.trim() ? () => setQuery('') : undefined}
                  />
                </Card>
              ),
            };
          })}
        />
      </div>
    </AppShell>
  );
}

export default function InvestorMessagesPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<AppShell role="investor"><InvestorMessagesSkeleton /></AppShell>}>
        <InvestorMessagesContent />
      </Suspense>
    </ToastProvider>
  );
}
