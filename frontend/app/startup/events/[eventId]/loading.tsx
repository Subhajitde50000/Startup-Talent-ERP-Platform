import React from 'react';
import { AppShell, Card, SkeletonCard, SkeletonRow } from '@/components/ui/index';

export function StartupEventDetailSkeletonContent() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <SkeletonCard />
      <Card>
        <SkeletonRow />
      </Card>
    </div>
  );
}

export default function StartupEventDetailLoading() {
  return (
    <AppShell role="startup">
      <StartupEventDetailSkeletonContent />
    </AppShell>
  );
}
