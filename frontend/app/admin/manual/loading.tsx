import React from 'react';
import { AppShell, Card, Skeleton, SkeletonCard } from '@/components/ui/index';

export function AdminManualSkeletonContent() {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={160} height={14} />
          <Skeleton width={380} height={38} />
          <Skeleton width={460} height={16} />
        </div>
        <div className="fm-page-header__actions">
          <Skeleton width={90} height={38} radius={999} />
          <Skeleton width={104} height={38} radius={999} />
          <Skeleton width={156} height={38} radius={999} />
        </div>
      </div>

      <Card variant="hero">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <Skeleton width={150} height={24} radius={999} />
            <Skeleton width={190} height={24} radius={999} />
          </div>
          <Skeleton width="75%" height={24} />
          <div className="fm-row">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="fm-col-3">
                <Skeleton width="100%" height={56} radius={10} />
              </div>
            ))}
          </div>
        </div>
      </Card>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Skeleton key={i} width={150} height={34} radius={999} />
        ))}
      </div>

      <div className="fm-row">
        {[1, 2, 3].map((i) => (
          <div key={i} className="fm-col-4">
            <SkeletonCard lines={4} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminManualLoading() {
  return (
    <AppShell role="admin">
      <AdminManualSkeletonContent />
    </AppShell>
  );
}
