import React from 'react';
import { Skeleton, SkeletonCard } from '@/components/ui/index';

export default function AdminLoginLoading() {
  return (
    <div className="fm-app flex min-h-screen flex-col justify-between">
      <Skeleton className="h-8 w-full rounded-none" />
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="mx-auto w-full max-w-md space-y-6" style={{ maxWidth: 440 }}>
          <div className="flex items-center gap-3">
            <Skeleton className="h-11 w-11 rounded-lg" />
            <div className="space-y-2">
              <Skeleton className="h-6 w-36" />
              <Skeleton className="h-4 w-56" />
            </div>
          </div>
          <SkeletonCard />
        </div>
      </main>
      <Skeleton className="h-12 w-full rounded-none" />
    </div>
  );
}
