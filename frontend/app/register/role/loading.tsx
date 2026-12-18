import React from 'react';
import { Skeleton, SkeletonCard } from '@/components/ui/index';

export default function RegisterRoleLoading() {
  return (
    <div className="fm-app flex min-h-screen items-center justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6" style={{ maxWidth: 440 }}>
        <div className="space-y-2">
          <Skeleton className="h-7 w-52" />
          <Skeleton className="h-4 w-72" />
        </div>
        <SkeletonCard />
      </div>
    </div>
  );
}
