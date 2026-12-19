import { AppShell, Card, Skeleton } from '@/components/ui/index';

export function StartupMessagesSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Skeleton width={160} height={14} />
        <Skeleton width={220} height={28} />
        <Skeleton width={320} height={16} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 'var(--fm-gap)' }}>
        <Card>
          <Skeleton width="100%" height={40} />
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Skeleton width="100%" height={52} />
            <Skeleton width="100%" height={52} />
            <Skeleton width="100%" height={52} />
          </div>
        </Card>
        <div style={{ gridColumn: 'span 2' }}>
          <Card variant="lg">
            <Skeleton width={180} height={18} />
            <div style={{ marginTop: 16 }}>
              <Skeleton width="100%" height={240} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function Loading() {
  return (
    <AppShell role="startup">
      <StartupMessagesSkeleton />
    </AppShell>
  );
}
