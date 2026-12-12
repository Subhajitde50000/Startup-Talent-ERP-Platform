'use client';

import React from 'react';
import { AppShell, Card, Skeleton } from '@/components/ui/index';

export function ResumeEditorSkeletonContent() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span className="fm-sr-only" role="status">
        Loading…
      </span>
      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ width: '100%' }}>
          <Skeleton height={14} width={180} />
          <Skeleton height={34} width={260} style={{ marginTop: 8 }} />
          <Skeleton height={16} width={380} style={{ marginTop: 8 }} />
        </div>
      </div>

      <Card>
        <Skeleton height={20} width={160} style={{ marginBottom: 16 }} />
        <div className="fm-row" style={{ gap: 16 }}>
          <div style={{ flex: '1 1 260px' }}>
            <Skeleton height={42} width="100%" />
          </div>
          <div style={{ flex: '1 1 260px' }}>
            <Skeleton height={42} width="100%" />
          </div>
        </div>
      </Card>

      <Card>
        <Skeleton height={20} width={180} style={{ marginBottom: 16 }} />
        <div className="fm-row" style={{ gap: 16 }}>
          <div style={{ flex: '1 1 240px' }}>
            <Skeleton height={42} width="100%" />
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <Skeleton height={42} width="100%" />
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <Skeleton height={42} width="100%" />
          </div>
        </div>
      </Card>

      <Card>
        <Skeleton height={20} width={180} style={{ marginBottom: 12 }} />
        <Skeleton height={100} width="100%" />
      </Card>
    </div>
  );
}

export default function NewResumeLoading() {
  return (
    <AppShell role="jobseeker">
      <ResumeEditorSkeletonContent />
    </AppShell>
  );
}
