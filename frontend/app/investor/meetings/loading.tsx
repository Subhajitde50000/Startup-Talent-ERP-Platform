'use client';

import { AppShell, InvestorSplitSkeleton, PageSkeletonHeader } from '@/components/ui/index';

export function MeetingsSkeleton() {
  return (
    <InvestorSplitSkeleton
      label="Loading meetings…"
      statCount={4}
      statMinWidth={200}
      filterCount={5}
      filterWidth={108}
      listTitleWidth={180}
      listRows={3}
      heroActionWidth={160}
      sideCardTitleWidth={150}
    />
  );
}

export default function InvestorMeetingsLoading() {
  return (
    <AppShell role="investor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageSkeletonHeader
          eyebrowWidth={130}
          titleWidth={250}
          subtitleWidth={350}
          actions={[{ width: 165, height: 44 }]}
        />
        <MeetingsSkeleton />
      </div>
    </AppShell>
  );
}
