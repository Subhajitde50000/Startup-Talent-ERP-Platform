'use client';

import { AppShell, InvestorSplitSkeleton, PageSkeletonHeader } from '@/components/ui/index';

export function DataRoomsSkeleton() {
  return (
    <InvestorSplitSkeleton
      label="Loading data room access…"
      statCount={4}
      statMinWidth={200}
      filterCount={5}
      filterWidth={112}
      listTitleWidth={180}
      listRows={3}
      heroActionWidth={160}
      sideCardTitleWidth={160}
    />
  );
}

export default function InvestorDataRoomsLoading() {
  return (
    <AppShell role="investor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageSkeletonHeader
          eyebrowWidth={130}
          titleWidth={240}
          subtitleWidth={340}
          actions={[
            { width: 100, height: 44 },
            { width: 170, height: 44 },
          ]}
        />
        <DataRoomsSkeleton />
      </div>
    </AppShell>
  );
}
