import React from 'react';
import { Skeleton, SkeletonCard, SkeletonRow } from '@/components/ui/index';

export default function InvestorBillingLoading() {
  return (
    <div className="mx-auto max-w-[1300px] space-y-5 p-6">
      <Skeleton className="h-8 w-56" />
      <SkeletonCard />
      <SkeletonRow />
      <SkeletonRow />
    </div>
  );
}
