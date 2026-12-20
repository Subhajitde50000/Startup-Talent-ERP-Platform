'use client';

import { AppShell, InvestorSplitSkeleton, PageSkeletonHeader } from '@/components/ui/index';

export function CommitmentsSkeleton() {
  return (
    <InvestorSplitSkeleton
      label="Loading commitments…"
      statCount={5}
      statMinWidth={180}
      filterCount={4}
      filterWidth={120}
      listTitleWidth={180}
      listRows={4}
      heroActionWidth={160}
      sideCardTitleWidth={150}
    />
  );
}

export default function InvestorCommitmentsLoading() {
  return (
    <AppShell role="investor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageSkeletonHeader
          eyebrowWidth={130}
          titleWidth={290}
          subtitleWidth={350}
          actions={[{ width: 175, height: 44 }]}
        />
        <CommitmentsSkeleton />
      </div>
    </AppShell>
  );
}
