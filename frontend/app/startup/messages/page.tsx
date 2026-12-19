'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import {
  AppShell,
  Card,
  EmptyState,
  PageHeader,
  SearchPill,
  Tabs,
  ToastProvider,
} from '@/components/ui/index';
import { StartupMessagesSkeleton } from './loading';

const MESSAGE_TABS = ['Investors', 'Mentors', 'Candidates', 'Unread'];

const TAB_CONFIG: Record<string, { title: string; description: string; actionLabel: string; actionHref: string }> = {
  Investors: {
    title: 'No investor conversations yet',
    description: 'Reach out to investors from your pipeline or discover matched investors to start a thread.',
    actionLabel: 'Browse investors',
    actionHref: '/startup/investors',
  },
  Mentors: {
    title: 'No mentor conversations yet',
    description: 'Active mentorship threads and session notes appear here once you connect with a mentor.',
    actionLabel: 'View mentors',
    actionHref: '/startup/mentors',
  },
  Candidates: {
    title: 'No candidate conversations yet',
    description: 'Conversations with applicants and shortlisted talent will appear here.',
    actionLabel: 'Open hiring',
    actionHref: '/startup/hiring',
  },
  Unread: {
    title: 'No unread messages',
    description: 'You are caught up across all investor, mentor, and candidate threads.',
    actionLabel: 'Schedule a meeting',
    actionHref: '/startup/meetings',
  },
};

function StartupMessagesContent() {
  const { user } = useAuth() as { user: { display_name?: string | null; avatar_url?: string | null } | null };
  const [tab, setTab] = useState('Investors');
  const [query, setQuery] = useState('');

  return (
    <AppShell
      role="startup"
      userName={user?.display_name || undefined}
      userAvatarUrl={user?.avatar_url || undefined}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Startup', href: '/startup/dashboard' },
            { label: 'Messages' },
          ]}
          title="Messages"
          subtitle="Secure conversations with investors, mentors, and candidates."
          actions={
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Link href="/startup/meetings" className="fm-btn fm-btn--light">
                Schedule meeting
              </Link>
              <Link href="/startup/data-room/requests" className="fm-btn fm-btn--ghost">
                Data room requests
              </Link>
            </div>
          }
        />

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
            const cfg = TAB_CONFIG[t] || TAB_CONFIG.Investors;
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
                  <p className="fm-muted" style={{ margin: '14px 0 0', fontSize: 12, textAlign: 'center' }}>
                    Messages are secure and logged for audit. Do not share bank or off-platform payment details over chat.
                  </p>
                </Card>
              ),
            };
          })}
        />
      </div>
    </AppShell>
  );
}

export default function StartupMessagesPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<AppShell role="startup"><StartupMessagesSkeleton /></AppShell>}>
        <StartupMessagesContent />
      </Suspense>
    </ToastProvider>
  );
}
