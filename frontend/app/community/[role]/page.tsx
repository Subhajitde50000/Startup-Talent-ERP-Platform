'use client';

import React, { Suspense } from 'react';
import { useParams } from 'next/navigation';
import CommunityShell from '../community-shell';

const TypedCommunityShell = CommunityShell as unknown as React.ComponentType<{
  role: string;
  shellMode: string;
}>;

export default function DynamicRoleCommunityPage() {
  const params = useParams<{ role?: string }>();
  const role = params?.role || 'startup';
  return (
    <Suspense fallback={<div className="fm-app min-h-screen" />}>
      <TypedCommunityShell role={role} shellMode={role} />
    </Suspense>
  );
}
