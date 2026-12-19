import React from 'react';
import { Skeleton, SkeletonCard } from '@/components/ui/index';

export function PortfolioCompanySkeleton() {
  return (
    <div className="mx-auto max-w-[1300px] space-y-5 p-6">
      <Skeleton className="h-8 w-64" />
      <SkeletonCard />
      <SkeletonCard />
    </div>
  );
}

export default PortfolioCompanySkeleton;
