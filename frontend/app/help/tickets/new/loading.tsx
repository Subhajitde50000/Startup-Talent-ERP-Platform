import React from 'react';
import { Card, Skeleton } from '@/components/ui/index';

export function NewSupportTicketSkeletonContent() {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={220} height={14} />
          <Skeleton width={300} height={38} />
          <Skeleton width={420} height={16} />
        </div>
        <div className="fm-page-header__actions">
          <Skeleton width={110} height={38} radius={999} />
          <Skeleton width={110} height={38} radius={999} />
        </div>
      </div>

      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Skeleton width={200} height={20} />
          <Skeleton width="100%" height={40} radius={10} />
          <div className="fm-row">
            <div className="fm-col-6">
              <Skeleton width="100%" height={40} radius={10} />
            </div>
            <div className="fm-col-6">
              <Skeleton width="100%" height={40} radius={10} />
            </div>
          </div>
          <Skeleton width="100%" height={120} radius={10} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Skeleton width={88} height={38} radius={999} />
            <Skeleton width={128} height={38} radius={999} />
          </div>
        </div>
      </Card>
    </div>
  );
}

export default function NewSupportTicketLoading() {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-canvas, #FAF8F4)',
        padding: '32px 16px',
      }}
    >
      <div style={{ maxWidth: 1040, margin: '0 auto' }}>
        <NewSupportTicketSkeletonContent />
      </div>
    </div>
  );
}
