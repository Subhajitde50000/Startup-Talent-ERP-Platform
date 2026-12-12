'use client';

import React from 'react';
import { AppShell, Card, Skeleton, SkeletonCard } from '@/components/ui/index';

export function ResumesHubSkeletonContent() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span className="fm-sr-only" role="status">
        Loading…
      </span>
      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ width: '100%' }}>
          <Skeleton height={14} width={140} />
          <Skeleton height={34} width={240} style={{ marginTop: 8 }} />
          <Skeleton height={16} width={360} style={{ marginTop: 8 }} />
        </div>
        <div className="fm-page-header__actions">
          <Skeleton height={44} width={150} style={{ borderRadius: 999 }} />
        </div>
      </div>

      <Card>
        <div className="fm-row" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <Skeleton height={40} width={280} style={{ borderRadius: 999 }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <Skeleton height={34} width={70} style={{ borderRadius: 999 }} />
            <Skeleton height={34} width={76} style={{ borderRadius: 999 }} />
            <Skeleton height={34} width={96} style={{ borderRadius: 999 }} />
          </div>
        </div>
      </Card>

      <div className="fm-row" style={{ gap: 16 }}>
        <div style={{ flex: '1 1 360px', minWidth: 0 }}>
          <SkeletonCard />
        </div>
        <div style={{ flex: '1 1 360px', minWidth: 0 }}>
          <SkeletonCard />
        </div>
        <div style={{ flex: '1 1 360px', minWidth: 0 }}>
          <SkeletonCard />
        </div>
      </div>
    </div>
  );
}

export default function ResumesHubLoading() {
  return (
    <AppShell role="jobseeker">
      <ResumesHubSkeletonContent />
    </AppShell>
  );
}
