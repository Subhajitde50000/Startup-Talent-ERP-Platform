import { AppShell, Card, Skeleton } from '@/components/ui/index';

export function InvestorCompareSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Skeleton width={160} height={14} />
        <Skeleton width={260} height={28} />
        <Skeleton width={360} height={16} />
      </div>
      <Card variant="lg">
        <Skeleton width="100%" height={42} />
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Skeleton width="100%" height={36} />
          <Skeleton width="100%" height={36} />
          <Skeleton width="100%" height={36} />
          <Skeleton width="100%" height={36} />
          <Skeleton width="100%" height={36} />
        </div>
      </Card>
    </div>
  );
}

export default function Loading() {
  return (
    <AppShell role="investor">
      <InvestorCompareSkeleton />
    </AppShell>
  );
}
