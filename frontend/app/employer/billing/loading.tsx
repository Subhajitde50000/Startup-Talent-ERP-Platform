import React from 'react';
import { AppShell, Card, Skeleton, SkeletonStat } from '@/components/ui/index';

export function EmployerBillingSkeletonContent() {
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
      </div>

      <div className="fm-row">
        <div className="fm-col-4">
          <SkeletonStat />
        </div>
        <div className="fm-col-4">
          <SkeletonStat />
        </div>
        <div className="fm-col-4">
          <SkeletonStat />
        </div>
      </div>

      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Skeleton width={220} height={20} />
          <Skeleton width="100%" height={90} radius={12} />
        </div>
      </Card>
    </div>
  );
}

export default function EmployerBillingLoading() {
  return (
    <AppShell role="employer">
      <EmployerBillingSkeletonContent />
    </AppShell>
  );
}
