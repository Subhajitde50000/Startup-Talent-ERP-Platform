import React from 'react';
import { AdminListSkeleton, AppShell } from '@/components/ui/index';

export function AdminConfigSkeletonContent() {
  return (
    <AdminListSkeleton
      breadcrumbWidth={220}
      titleWidth={360}
      subtitleWidth={480}
      actionWidths={[95, 135]}
      statCount={4}
      statLabelWidth={140}
      statSubWidth={170}
      filterWidths={[180, 175, 190]}
      rowCount={3}
      cardTitleWidth={240}
      cardGap={12}
    />
  );
}

export default function AdminConfigLoading() {
  return (
    <AppShell role="admin">
      <AdminConfigSkeletonContent />
    </AppShell>
  );
}
