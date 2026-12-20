'use client';

import { AppShell, InvestorSplitSkeleton, PageSkeletonHeader } from '@/components/ui/index';

export function SearchesSkeleton() {
  return (
    <InvestorSplitSkeleton
      label="Loading saved searches…"
      statCount={3}
      statMinWidth={200}
      filterCount={3}
      filterWidth={130}
      listTitleWidth={180}
      listRows={3}
      heroActionWidth={160}
      sideCardTitleWidth={150}
    />
  );
}

export default function InvestorSearchesLoading() {
  return (
    <AppShell role="investor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageSkeletonHeader
          eyebrowWidth={140}
          titleWidth={280}
          subtitleWidth={360}
          actions={[{ width: 170, height: 44 }]}
        />
        <SearchesSkeleton />
      </div>
    </AppShell>
  );
}
