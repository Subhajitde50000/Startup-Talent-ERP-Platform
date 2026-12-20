import { AppShell, Card, Skeleton } from '@/components/ui/index';

export function MentorshipBillingSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Skeleton width={200} height={14} />
        <Skeleton width={260} height={28} />
        <Skeleton width={340} height={16} />
      </div>
      <div className="fm-row" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: '1.6 1 460px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
          <Card variant="lg">
            <Skeleton width={180} height={18} />
            <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <Skeleton width="100%" height={56} />
              <Skeleton width="100%" height={56} />
              <Skeleton width="100%" height={56} />
              <Skeleton width="100%" height={56} />
              <Skeleton width="100%" height={56} />
              <Skeleton width="100%" height={56} />
            </div>
          </Card>
          <Card variant="lg">
            <Skeleton width={160} height={18} />
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Skeleton width="100%" height={36} />
              <Skeleton width="100%" height={36} />
            </div>
          </Card>
        </div>
        <div style={{ flex: '1 1 260px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
          <Card>
            <Skeleton width={130} height={18} />
            <div style={{ marginTop: 12 }}>
              <Skeleton width={80} height={28} />
            </div>
            <div style={{ marginTop: 10 }}>
              <Skeleton width="90%" height={14} />
            </div>
          </Card>
          <Card>
            <Skeleton width={140} height={18} />
            <div style={{ marginTop: 12 }}>
              <Skeleton width="90%" height={14} />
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
      <MentorshipBillingSkeleton />
    </AppShell>
  );
}
