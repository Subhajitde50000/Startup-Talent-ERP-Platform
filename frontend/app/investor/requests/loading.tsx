'use client';

import { AppShell, InvestorSplitSkeleton, PageSkeletonHeader } from '@/components/ui/index';

export function RequestsSkeleton() {
  return (
    <InvestorSplitSkeleton
      label="Loading intro requests…"
      statCount={0}
      filterCount={0}
      listTitleWidth={170}
      listRows={3}
      heroActionWidth={150}
      sideCardTitleWidth={150}
    />
  );
}

export default function InvestorRequestsLoading() {
  return (
    <AppShell role="investor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageSkeletonHeader
          eyebrowWidth={130}
          titleWidth={220}
          subtitleWidth={340}
          actions={[{ width: 150, height: 44 }]}
        />
        <RequestsSkeleton />
      </div>
    </AppShell>
  );
}
