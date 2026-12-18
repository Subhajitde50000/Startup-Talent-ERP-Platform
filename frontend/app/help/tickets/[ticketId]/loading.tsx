import React from 'react';
import { Card, Skeleton, SkeletonRow } from '@/components/ui/index';

export function SupportTicketDetailSkeletonContent() {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={230} height={14} />
          <Skeleton width={340} height={38} />
          <Skeleton width={200} height={16} />
        </div>
        <div className="fm-page-header__actions">
          <Skeleton width={110} height={38} radius={999} />
          <Skeleton width={132} height={38} radius={999} />
        </div>
      </div>

      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <Skeleton width={96} height={22} radius={999} />
            <Skeleton width={88} height={22} radius={999} />
          </div>
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      </Card>
    </div>
  );
}

export default function SupportTicketDetailLoading() {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-canvas, #FAF8F4)',
        padding: '32px 16px',
      }}
    >
      <div style={{ maxWidth: 1040, margin: '0 auto' }}>
        <SupportTicketDetailSkeletonContent />
      </div>
    </div>
  );
}
