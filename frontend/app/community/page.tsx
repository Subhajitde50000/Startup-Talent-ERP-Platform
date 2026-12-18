'use client';

import React, { Suspense, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Spinner } from '@/components/ui/index';
import { primaryRole, useAuth } from '@/lib/auth-context';
import CommunityShell from './community-shell';

const TypedCommunityShell = CommunityShell as unknown as React.ComponentType<{
  role: string;
  shellMode: string;
}>;

const ROLE_COMMUNITY_ROUTES: Record<string, string> = {
  startup: '/startup/community',
  mentor: '/mentor/community',
  investor: '/investor/community',
  jobseeker: '/jobseeker/community',
  employer: '/employer/community',
  admin: '/admin/community',
};

export default function CommunityGlobalHubPage() {
  const router = useRouter();
  const { user, loading } = useAuth() as unknown as { user: unknown; loading: boolean };
  const role = primaryRole(user) as string | undefined;
  const target = role ? ROLE_COMMUNITY_ROUTES[role] : null;

  useEffect(() => {
    if (!loading && target) {
      router.replace(target);
    }
  }, [loading, target, router]);

  if (!loading && target) {
    return (
      <div className="fm-app flex min-h-[40vh] items-center justify-center gap-2 text-xs" style={{ color: 'var(--fm-muted)' }}>
        <Spinner size={15} label="Opening community" />
        <span>Opening your workspace community…</span>
      </div>
    );
  }

  return (
    <Suspense fallback={<div className="fm-app min-h-screen" />}>
      <TypedCommunityShell role="global" shellMode="none" />
    </Suspense>
  );
}
