import React from 'react';
import { Skeleton, SkeletonCard } from '@/components/ui/index';

export default function MenteeStartupProfileLoading() {
  return (
    <div className="mx-auto max-w-[1300px] space-y-5 p-6">
      <div className="space-y-2">
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-8 w-64" />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <SkeletonCard />
      </div>
    </div>
  );
}
