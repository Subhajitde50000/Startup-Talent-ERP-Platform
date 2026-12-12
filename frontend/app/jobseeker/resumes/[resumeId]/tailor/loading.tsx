'use client';

import React from 'react';
import { AppShell, Card, Skeleton, SkeletonRow } from '@/components/ui/index';

export function TailorSkeletonContent() {
  return (
    <div className="space-y-6" aria-busy="true">
      <span className="fm-sr-only" role="status">
        Loading…
      </span>
      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ width: '100%' }}>
          <Skeleton height={14} width={200} />
          <Skeleton height={34} width={260} style={{ marginTop: 8 }} />
          <Skeleton height={16} width={380} style={{ marginTop: 8 }} />
        </div>
      </div>

      <div className="fm-row" style={{ gap: 16, alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 340px', minWidth: 0 }}>
          <Card>
            <Skeleton height={20} width={180} style={{ marginBottom: 14 }} />
            <Skeleton height={140} width="100%" />
            <Skeleton height={44} width="100%" style={{ marginTop: 14, borderRadius: 999 }} />
          </Card>
        </div>
        <div style={{ flex: '2 1 460px', minWidth: 0 }}>
          <Card>
            <Skeleton height={20} width={200} style={{ marginBottom: 14 }} />
            <SkeletonRow />
            <SkeletonRow className="mt-3" />
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function TailorLoading() {
  return (
    <AppShell role="jobseeker">
      <TailorSkeletonContent />
    </AppShell>
  );
}
