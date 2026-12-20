'use client';

import { AppShell, InvestorSplitSkeleton, PageSkeletonHeader } from '@/components/ui/index';

export function ShortlistSkeleton() {
  return (
    <InvestorSplitSkeleton
      label="Loading shortlist…"
      statCount={3}
      statMinWidth={200}
      filterCount={5}
      filterWidth={96}
      listTitleWidth={180}
      listRows={3}
      heroActionWidth={150}
      sideCardTitleWidth={150}
    />
  );
}

export default function InvestorShortlistLoading() {
  return (
    <AppShell role="investor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageSkeletonHeader
          eyebrowWidth={120}
          titleWidth={200}
          subtitleWidth={320}
          actions={[
            { width: 110, height: 44 },
            { width: 150, height: 44 },
          ]}
        />
        <ShortlistSkeleton />
      </div>
    </AppShell>
  );
}
