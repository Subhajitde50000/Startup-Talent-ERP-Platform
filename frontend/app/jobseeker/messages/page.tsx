'use client';

import React, { Suspense, useState } from 'react';
import {
  AppShell,
  Card,
  EmptyState,
  FilterChips,
  Icon,
  PageHeader,
} from '@/components/ui/index';
import { JobSeekerMessagesSkeletonContent } from './loading';

type MessageFilter = 'All' | 'Unread' | 'Interviews';

const MESSAGE_FILTERS: Array<{ value: MessageFilter; label: string }> = [
  { value: 'All', label: 'All' },
  { value: 'Unread', label: 'Unread' },
  { value: 'Interviews', label: 'Interviews' },
];

function JobSeekerMessagesContent() {
  const [filter, setFilter] = useState<MessageFilter>('All');
  const [search, setSearch] = useState('');

  return (
    <AppShell role="jobseeker">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Job Seeker', href: '/jobseeker/dashboard' },
            { label: 'Messages' },
          ]}
          title="Messages"
          subtitle="Direct conversations with hiring teams, recruiters, and interview coordinators."
        />

        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ position: 'relative', maxWidth: 420 }}>
              <input
                type="search"
                className="fm-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search conversations…"
                aria-label="Search conversations"
                style={{ paddingLeft: 36 }}
              />
              <span
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                  display: 'inline-flex',
                }}
              >
                <Icon name="search" size={16} />
              </span>
            </div>

            <FilterChips
              options={MESSAGE_FILTERS}
              value={filter}
              onChange={(v) => setFilter(v as MessageFilter)}
              ariaLabel="Filter messages"
            />
          </div>
        </Card>

        <Card>
          <EmptyState
            icon="message"
            title="No messages yet"
            description="Conversations with employers and recruiters will appear here once you apply or receive an interview invite."
            actionLabel="Browse Jobs"
            actionHref="/jobseeker/jobs"
          />
        </Card>
      </div>
    </AppShell>
  );
}

export default function JobSeekerMessagesPage() {
  return (
    <Suspense fallback={<JobSeekerMessagesSkeletonContent />}>
      <JobSeekerMessagesContent />
    </Suspense>
  );
}
