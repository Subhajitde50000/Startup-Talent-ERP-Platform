import React from 'react';
import { Skeleton, SkeletonCard } from '@/components/ui/index';

export default function DynamicRoleCommunityLoading() {
  return (
    <div className="fm-app mx-auto max-w-[1440px] space-y-5 p-6">
      <Skeleton className="h-7 w-48" />
      <SkeletonCard />
    </div>
  );
}
