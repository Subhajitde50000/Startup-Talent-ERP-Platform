import React from 'react';
import { Skeleton, SkeletonCard, SkeletonRow } from '@/components/ui/index';

export default function InvestorMessagesLoading() {
  return (
    <div className="mx-auto max-w-[1300px] space-y-5 p-6">
      <Skeleton className="h-8 w-44" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-2">
          <SkeletonRow />
          <SkeletonRow />
        </div>
        <div className="lg:col-span-2">
          <SkeletonCard />
        </div>
      </div>
    </div>
  );
}
