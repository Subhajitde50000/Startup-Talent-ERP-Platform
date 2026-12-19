import React from 'react';
import { Skeleton, SkeletonCard } from '@/components/ui/index';

export default function InvestorCompareLoading() {
  return (
    <div className="mx-auto max-w-[1300px] space-y-5 p-6">
      <Skeleton className="h-8 w-56" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    </div>
  );
}
