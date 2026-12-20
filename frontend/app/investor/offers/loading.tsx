'use client';

import { AppShell, InvestorSplitSkeleton, PageSkeletonHeader } from '@/components/ui/index';

export function OffersSkeleton() {
  return (
    <InvestorSplitSkeleton
      label="Loading offers…"
      statCount={5}
      statMinWidth={180}
      filterCount={7}
      filterWidth={105}
      listTitleWidth={180}
      listRows={3}
      heroActionWidth={150}
      sideCardTitleWidth={150}
    />
  );
}

export default function InvestorOffersLoading() {
  return (
    <AppShell role="investor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageSkeletonHeader
          eyebrowWidth={130}
          titleWidth={260}
          subtitleWidth={340}
          actions={[
            { width: 140, height: 38 },
            { width: 130, height: 44 },
          ]}
        />
        <OffersSkeleton />
      </div>
    </AppShell>
  );
}
