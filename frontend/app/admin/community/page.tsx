import React, { Suspense } from 'react';
import CommunityShell from '@/app/community/community-shell';

const TypedCommunityShell = CommunityShell as unknown as React.ComponentType<{
  role: string;
  shellMode: string;
}>;

export default function AdminCommunityPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f5f0e8]" />}>
      <TypedCommunityShell role="admin" shellMode="admin" />
    </Suspense>
  );
}
