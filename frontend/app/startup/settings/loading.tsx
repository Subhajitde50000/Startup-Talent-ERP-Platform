import React from 'react';
import { Skeleton, SkeletonCard } from '@/components/ui/index';

export default function StartupSettingsLoading() {
  return (
    <div className="mx-auto max-w-[1300px] space-y-5 p-6">
      <div className="space-y-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80" />
      </div>
      <SkeletonCard />
      <SkeletonCard />
    </div>
  );
}
