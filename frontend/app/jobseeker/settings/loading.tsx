import React from 'react';
import { AppShell, Card, Skeleton } from '@/components/ui/index';

export function JobSeekerSettingsSkeletonContent() {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={190} height={14} />
          <Skeleton width={260} height={38} />
          <Skeleton width={440} height={16} />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} width={132} height={34} radius={999} />
        ))}
      </div>

      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Skeleton width={220} height={20} />
          <Skeleton width="100%" height={40} radius={10} />
          <Skeleton width="100%" height={40} radius={10} />
          <div className="fm-row">
            <div className="fm-col-6">
              <Skeleton width="100%" height={40} radius={10} />
            </div>
            <div className="fm-col-6">
              <Skeleton width="100%" height={40} radius={10} />
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

export default function JobSeekerSettingsLoading() {
  return (
    <AppShell role="jobseeker">
      <JobSeekerSettingsSkeletonContent />
    </AppShell>
  );
}
