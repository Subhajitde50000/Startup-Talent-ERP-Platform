import React from 'react';
import { AppShell, Card, SkeletonRow, SkeletonStat } from '@/components/ui/index';

export function StartupEventsSkeletonContent() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="fm-row">
        {[1, 2, 3].map((i) => (
          <div key={i} className="fm-col-4">
            <SkeletonStat />
          </div>
        ))}
      </div>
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

export default function StartupEventsLoading() {
  return (
    <AppShell role="startup">
      <StartupEventsSkeletonContent />
    </AppShell>
  );
}
