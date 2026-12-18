import React from 'react';
import { Card, Skeleton, SkeletonCard } from '@/components/ui/index';

export function HelpCenterSkeletonContent() {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={160} height={14} />
          <Skeleton width={300} height={38} />
          <Skeleton width={420} height={16} />
        </div>
        <div className="fm-page-header__actions">
          <Skeleton width={104} height={38} radius={999} />
          <Skeleton width={132} height={38} radius={999} />
        </div>
      </div>

      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Skeleton width="100%" height={42} radius={10} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Skeleton width={88} height={32} radius={999} />
            <Skeleton width={96} height={32} radius={999} />
            <Skeleton width={110} height={32} radius={999} />
          </div>
        </div>
      </Card>

      <div className="fm-row">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="fm-col-6">
            <SkeletonCard lines={3} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function HelpCenterLoading() {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-canvas, #FAF8F4)',
        padding: '32px 16px',
      }}
    >
      <div style={{ maxWidth: 1040, margin: '0 auto' }}>
        <HelpCenterSkeletonContent />
      </div>
    </div>
  );
}
