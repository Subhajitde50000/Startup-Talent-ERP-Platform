import { AppShell, Card, Skeleton } from '@/components/ui/index';

export function HiringRequestNewSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Skeleton width={180} height={14} />
        <Skeleton width={260} height={28} />
        <Skeleton width={320} height={16} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 'var(--fm-gap)' }}>
        <div style={{ gridColumn: 'span 2', display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
          <Card variant="lg">
            <Skeleton width={140} height={18} />
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Skeleton width="100%" height={42} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Skeleton width="100%" height={42} />
                <Skeleton width="100%" height={42} />
                <Skeleton width="100%" height={42} />
                <Skeleton width="100%" height={42} />
              </div>
            </div>
          </Card>
          <Card variant="lg">
            <Skeleton width={160} height={18} />
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Skeleton width="100%" height={42} />
                <Skeleton width="100%" height={42} />
              </div>
              <Skeleton width="100%" height={42} />
              <Skeleton width="100%" height={84} />
            </div>
          </Card>
        </div>
        <Card>
          <Skeleton width={150} height={18} />
          <div style={{ marginTop: 14 }}>
            <Skeleton width="100%" height={92} />
          </div>
          <div style={{ marginTop: 12 }}>
            <Skeleton width="85%" height={14} />
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function Loading() {
  return (
    <AppShell role="startup">
      <HiringRequestNewSkeleton />
    </AppShell>
  );
}
