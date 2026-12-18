import React from 'react';
import { SkeletonCard } from '@/components/ui/index';

export default function AcceptInviteLoading() {
  return (
    <div className="fm-app flex min-h-screen items-center justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md" style={{ maxWidth: 440 }}>
        <SkeletonCard />
      </div>
    </div>
  );
}
