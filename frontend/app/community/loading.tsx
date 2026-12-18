import React from 'react';
import { Skeleton, SkeletonCard, SkeletonRow } from '@/components/ui/index';

export default function CommunityLoading() {
  return (
    <div className="fm-app mx-auto max-w-[1440px] space-y-5 p-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <div className="space-y-2">
          <SkeletonRow />
          <SkeletonRow />
        </div>
      </div>
    </div>
  );
}
