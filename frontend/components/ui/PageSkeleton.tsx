import React from 'react';
import { Card } from './Card';
import { Skeleton, SkeletonRow, SkeletonStat, SkeletonText } from './Skeleton';

export interface AdminListSkeletonProps {
  breadcrumbWidth?: number;
  titleWidth?: number;
  subtitleWidth?: number;
  actionWidths?: number[];
  statCount?: number;
  statLabelWidth?: number;
  statSubWidth?: number;
  filterWidths?: number[];
  rowCount?: number;
  cardTitleWidth?: number;
  cardActionWidths?: number[];
  cardGap?: number;
}

export function AdminListSkeleton({
  breadcrumbWidth = 220,
  titleWidth = 360,
  subtitleWidth = 460,
  actionWidths = [100],
  statCount = 4,
  statLabelWidth = 120,
  statSubWidth = 150,
  filterWidths = [180, 190, 210],
  rowCount = 4,
  cardTitleWidth = 220,
  cardActionWidths = [],
  cardGap = 14,
}: AdminListSkeletonProps) {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <span className="fm-sr-only" role="status">
        Loading…
      </span>

      <div className="fm-page-header">
        <div className="fm-page-header__left" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Skeleton width={breadcrumbWidth} height={14} />
          <Skeleton width={titleWidth} height={38} />
          <Skeleton width={subtitleWidth} height={16} />
        </div>
        {actionWidths.length > 0 && (
          <div className="fm-page-header__actions" style={actionWidths.length > 1 ? { display: 'flex', gap: 8 } : undefined}>
            {actionWidths.map((w, idx) => (
              <Skeleton key={idx} width={w} height={44} style={{ borderRadius: 'var(--fm-r-pill)' }} />
            ))}
          </div>
        )}
      </div>

      {statCount > 0 && (
        <div className="fm-row">
          {Array.from({ length: statCount }).map((_, i) => (
            <Card key={i} style={{ flex: '1 1 200px', minWidth: 0 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Skeleton width={statLabelWidth} height={14} />
                <Skeleton width={70} height={34} />
                <Skeleton width={statSubWidth} height={13} />
              </div>
            </Card>
          ))}
        </div>
      )}

      {filterWidths.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {filterWidths.map((w, idx) => (
            <Skeleton key={idx} width={w} height={38} style={{ borderRadius: 'var(--fm-r-pill)' }} />
          ))}
        </div>
      )}

      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: cardGap }}>
          {cardActionWidths.length > 0 ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <Skeleton width={cardTitleWidth} height={22} />
              <div style={{ display: 'flex', gap: 8 }}>
                {cardActionWidths.map((w, idx) => (
                  <Skeleton key={idx} width={w} height={38} style={{ borderRadius: 'var(--fm-r-pill)' }} />
                ))}
              </div>
            </div>
          ) : (
            <Skeleton width={cardTitleWidth} height={20} />
          )}
          {Array.from({ length: rowCount }).map((_, idx) => (
            <SkeletonRow key={idx} />
          ))}
        </div>
      </Card>
    </div>
  );
}

export interface InvestorSplitSkeletonProps {
  label?: string;
  statCount?: number;
  statMinWidth?: number;
  filterCount?: number;
  filterWidth?: number;
  listTitleWidth?: number;
  listRows?: number;
  heroActionWidth?: number;
  sideCardTitleWidth?: number;
}

export function InvestorSplitSkeleton({
  label = 'Loading…',
  statCount = 4,
  statMinWidth = 200,
  filterCount = 5,
  filterWidth = 112,
  listTitleWidth = 180,
  listRows = 3,
  heroActionWidth = 150,
  sideCardTitleWidth = 150,
}: InvestorSplitSkeletonProps) {
  return (
    <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
      <span className="fm-sr-only" role="status">
        {label}
      </span>

      {statCount > 0 && (
        <div className="fm-row">
          {Array.from({ length: statCount }).map((_, idx) => (
            <div key={idx} style={{ flex: `1 1 ${statMinWidth}px`, minWidth: 0 }}>
              <SkeletonStat />
            </div>
          ))}
        </div>
      )}

      {filterCount > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {Array.from({ length: filterCount }).map((_, idx) => (
            <Skeleton
              key={idx}
              style={{ width: filterWidth, height: 36, borderRadius: 'var(--fm-r-pill)' }}
            />
          ))}
        </div>
      )}

      <div className="fm-row" style={{ alignItems: 'flex-start' }}>
        <div
          className="fm-card"
          style={{ flex: '1.6 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <Skeleton style={{ width: listTitleWidth, height: 20 }} />
          {Array.from({ length: listRows }).map((_, idx) => (
            <SkeletonRow key={idx} />
          ))}
        </div>

        <div
          style={{
            flex: '1 1 280px',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--fm-gap)',
          }}
        >
          <div
            className="fm-card fm-card--hero"
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <Skeleton style={{ width: '48%', height: 14, opacity: 0.25 }} />
            <Skeleton style={{ width: '75%', height: 26, opacity: 0.25 }} />
            <SkeletonText lines={2} />
            <Skeleton
              style={{ width: heroActionWidth, height: 40, borderRadius: 'var(--fm-r-pill)', opacity: 0.25 }}
            />
          </div>
          <div className="fm-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Skeleton style={{ width: sideCardTitleWidth, height: 18 }} />
            <SkeletonText lines={3} />
          </div>
        </div>
      </div>
    </div>
  );
}

export interface PageSkeletonHeaderProps {
  eyebrowWidth?: number;
  titleWidth?: number;
  subtitleWidth?: number;
  actions?: Array<{ width: number; height?: number }>;
}

export function PageSkeletonHeader({
  eyebrowWidth = 130,
  titleWidth = 240,
  subtitleWidth = 340,
  actions = [],
}: PageSkeletonHeaderProps) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        gap: 12,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Skeleton style={{ width: eyebrowWidth, height: 12 }} />
        <Skeleton style={{ width: titleWidth, height: 34 }} />
        <Skeleton style={{ width: subtitleWidth, height: 14 }} />
      </div>
      {actions.length > 0 && (
        <div style={{ display: 'flex', gap: 8 }}>
          {actions.map((a, idx) => (
            <Skeleton
              key={idx}
              style={{ width: a.width, height: a.height ?? 44, borderRadius: 'var(--fm-r-pill)' }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
