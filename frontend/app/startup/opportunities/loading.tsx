import React from 'react';
import { AppShell, Card, Skeleton, SkeletonRow, SkeletonStat } from '@/components/ui/index';

export function StartupOpportunitiesSkeletonContent() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="fm-row">
        {[1, 2, 3].map((i) => (
          <div key={i} className="fm-col-4">
            <SkeletonStat />
          </div>
        ))}
      </div>
      <Card>
        <Skeleton height={44} />
      </Card>
      <div className="fm-row">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="fm-col-6">
            <Card>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SkeletonRow />
                <SkeletonRow />
              </div>
            </Card>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function StartupOpportunitiesLoading() {
  return (
    <AppShell role="startup">
      <StartupOpportunitiesSkeletonContent />
    </AppShell>
  );
}
