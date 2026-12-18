import React from 'react';
import { Card, Skeleton, SkeletonRow } from '@/components/ui/index';

export function SupportTicketsSkeletonContent() {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={200} height={14} />
          <Skeleton width={280} height={38} />
          <Skeleton width={400} height={16} />
        </div>
        <div className="fm-page-header__actions">
          <Skeleton width={110} height={38} radius={999} />
          <Skeleton width={132} height={38} radius={999} />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Skeleton width={64} height={34} radius={999} />
        <Skeleton width={76} height={34} radius={999} />
        <Skeleton width={132} height={34} radius={999} />
        <Skeleton width={92} height={34} radius={999} />
        <Skeleton width={80} height={34} radius={999} />
      </div>

      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Skeleton width={140} height={20} />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      </Card>
    </div>
  );
}

export default function SupportTicketsLoading() {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-canvas, #FAF8F4)',
        padding: '32px 16px',
      }}
    >
      <div style={{ maxWidth: 1040, margin: '0 auto' }}>
        <SupportTicketsSkeletonContent />
      </div>
    </div>
  );
}
