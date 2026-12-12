import React from 'react';
import { AppShell, Card, Skeleton, SkeletonRow, SkeletonStat } from '@/components/ui/index';

export function InvestorEventsSkeletonContent() {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={210} height={14} />
          <Skeleton width={320} height={38} />
          <Skeleton width={440} height={16} />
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

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Skeleton width={96} height={34} radius={999} />
        <Skeleton width={144} height={34} radius={999} />
        <Skeleton width={76} height={34} radius={999} />
      </div>

      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Skeleton width="100%" height={40} radius={10} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Skeleton width={104} height={32} radius={999} />
            <Skeleton width={80} height={32} radius={999} />
            <Skeleton width={80} height={32} radius={999} />
            <Skeleton width={90} height={32} radius={999} />
          </div>
        </div>
      </Card>

      <div className="fm-row">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="fm-col-6">
            <Card>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Skeleton width="68%" height={20} />
                <SkeletonRow />
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 8 }}>
                  <Skeleton width={90} height={24} radius={999} />
                  <Skeleton width={100} height={32} radius={999} />
                </div>
              </div>
            </Card>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function InvestorEventsLoading() {
  return (
    <AppShell role="investor">
      <InvestorEventsSkeletonContent />
    </AppShell>
  );
}
