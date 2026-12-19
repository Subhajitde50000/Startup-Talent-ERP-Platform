import React from 'react';
import { Skeleton, SkeletonCard, SkeletonRow } from '@/components/ui/index';

export function DataRoomViewerSkeleton() {
  return (
    <div className="mx-auto max-w-[1300px] space-y-5 p-6">
      <Skeleton className="h-8 w-64" />
      <SkeletonCard />
      <SkeletonRow />
      <SkeletonRow />
    </div>
  );
}

export default DataRoomViewerSkeleton;
