import React from 'react';
import { Skeleton, SkeletonCard, SkeletonRow, SkeletonStat } from '@/components/ui/index';

export default function AdminPayoutsLoading() {
  return (
    <div className="mx-auto max-w-[1440px] space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96" />
        </div>
        <Skeleton className="h-9 w-40 rounded-full" />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SkeletonStat />
        <SkeletonStat />
        <SkeletonStat />
        <SkeletonStat />
      </div>

      <Skeleton className="h-9 w-96 rounded-full" />

      <SkeletonCard />
      <div className="space-y-2 rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--surface)] p-4">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </div>
    </div>
  );
}
