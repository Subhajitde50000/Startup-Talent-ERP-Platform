import React from 'react';
import { Skeleton, SkeletonCard } from '@/components/ui/index';

export default function OnboardingLoading() {
  return (
    <div className="fm-app flex min-h-screen items-center justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80" />
        <SkeletonCard />
      </div>
    </div>
  );
}
