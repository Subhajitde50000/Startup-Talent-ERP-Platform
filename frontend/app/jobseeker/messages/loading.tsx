import React from 'react';
import { AppShell, Card, Skeleton, SkeletonRow } from '@/components/ui/index';

export function JobSeekerMessagesSkeletonContent() {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={190} height={14} />
          <Skeleton width={240} height={38} />
          <Skeleton width={380} height={16} />
        </div>
      </div>

      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Skeleton width={200} height={20} />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      </Card>
    </div>
  );
}

export default function JobSeekerMessagesLoading() {
  return (
    <AppShell role="jobseeker">
      <JobSeekerMessagesSkeletonContent />
    </AppShell>
  );
}
