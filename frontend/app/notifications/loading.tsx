import React from 'react';
import { Card, Skeleton, SkeletonRow, SkeletonStat } from '@/components/ui/index';

export function NotificationsSkeletonContent() {
  return (
    <div
      aria-busy="true"
      style={{
        minHeight: '100vh',
        background: 'var(--bg-canvas, #FAF8F4)',
        padding: '32px 16px',
      }}
    >
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="fm-page-header">
          <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Skeleton width={160} height={14} />
            <Skeleton width={260} height={38} />
            <Skeleton width={440} height={16} />
          </div>
          <div className="fm-page-header__actions">
            <Skeleton width={140} height={38} radius={999} />
            <Skeleton width={104} height={38} radius={999} />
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
            <Skeleton width="100%" height={40} radius={10} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Skeleton width={90} height={32} radius={999} />
              <Skeleton width={88} height={32} radius={999} />
              <Skeleton width={96} height={32} radius={999} />
              <Skeleton width={102} height={32} radius={999} />
            </div>
          </div>
        </Card>

        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Skeleton width="55%" height={18} />
              <SkeletonRow />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function NotificationsLoading() {
  return <NotificationsSkeletonContent />;
}
