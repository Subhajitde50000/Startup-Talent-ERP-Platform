import { AppShell, Card, Skeleton } from '@/components/ui/index';

export function InvestorBillingSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Skeleton width={160} height={14} />
        <Skeleton width={260} height={28} />
        <Skeleton width={340} height={16} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 'var(--fm-gap)' }}>
        <Skeleton width="100%" height={92} />
        <Skeleton width="100%" height={92} />
        <Skeleton width="100%" height={92} />
      </div>
      <Card variant="lg">
        <Skeleton width={180} height={18} />
        <div style={{ marginTop: 14 }}>
          <Skeleton width="100%" height={180} />
        </div>
      </Card>
    </div>
  );
}

export default function Loading() {
  return (
    <AppShell role="investor">
      <InvestorBillingSkeleton />
    </AppShell>
  );
}
