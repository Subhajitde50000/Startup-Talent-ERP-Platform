import React from 'react';
import { AppShell, Card, Skeleton, SkeletonRow, SkeletonStat } from '@/components/ui/index';

export function InvestorEventDetailSkeletonContent() {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={230} height={14} />
          <Skeleton width={360} height={38} />
          <Skeleton width={280} height={16} />
        </div>
        <div className="fm-page-header__actions">
          <Skeleton width={132} height={38} radius={999} />
        </div>
      </div>

      <Card variant="hero">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Skeleton width={110} height={24} radius={999} />
          <Skeleton width={240} height={16} />
        </div>
      </Card>

      <div className="fm-row">
        <div className="fm-col-8" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Skeleton width={160} height={20} />
              <SkeletonRow />
              <SkeletonRow />
            </div>
          </Card>

          <div className="fm-row">
            <div className="fm-col-6">
              <SkeletonStat />
            </div>
            <div className="fm-col-6">
              <SkeletonStat />
            </div>
          </div>
        </div>

        <div className="fm-col-4" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Skeleton width={160} height={20} />
              <SkeletonRow />
              <Skeleton width="100%" height={38} radius={999} />
            </div>
          </Card>
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Skeleton width={140} height={20} />
              <SkeletonRow />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function InvestorEventDetailLoading() {
  return (
    <AppShell role="investor">
      <InvestorEventDetailSkeletonContent />
    </AppShell>
  );
}
