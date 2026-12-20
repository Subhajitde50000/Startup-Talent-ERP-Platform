import React from 'react';
import { AdminListSkeleton, AppShell } from '@/components/ui/index';

export function AdminAiQualitySkeletonContent() {
  return (
    <AdminListSkeleton
      breadcrumbWidth={220}
      titleWidth={380}
      subtitleWidth={460}
      actionWidths={[100]}
      statCount={4}
      statLabelWidth={120}
      statSubWidth={150}
      filterWidths={[180, 190, 210]}
      rowCount={4}
      cardTitleWidth={220}
      cardActionWidths={[150, 140]}
      cardGap={14}
    />
  );
}

export default function AdminAiQualityLoading() {
  return (
    <AppShell role="admin">
      <AdminAiQualitySkeletonContent />
    </AppShell>
  );
}
