import React from 'react';
import { AppShell, Card, Skeleton, SkeletonRow } from '@/components/ui/index';

export function JobSeekerCompanySkeletonContent() {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={190} height={14} />
          <Skeleton width={280} height={38} />
          <Skeleton width={400} height={16} />
        </div>
        <div className="fm-page-header__actions">
          <Skeleton width={96} height={38} radius={999} />
        </div>
      </div>

      <Card variant="hero">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <Skeleton width={64} height={64} radius={16} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
            <Skeleton width={220} height={22} />
            <Skeleton width={320} height={14} />
          </div>
        </div>
      </Card>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Skeleton width={96} height={34} radius={999} />
        <Skeleton width={116} height={34} radius={999} />
        <Skeleton width={140} height={34} radius={999} />
        <Skeleton width={120} height={34} radius={999} />
      </div>

      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Skeleton width={180} height={20} />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      </Card>
    </div>
  );
}

export default function JobSeekerCompanyLoading() {
  return (
    <AppShell role="jobseeker">
      <JobSeekerCompanySkeletonContent />
    </AppShell>
  );
}
