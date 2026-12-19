'use client';

import React from 'react';
import { AppShell, PageHeader } from '@/components/ui/index';
import AccountSettings from '@/components/account-settings';
import { useAuth } from '@/lib/auth-context';

export default function StartupSettingsPage() {
  const { user } = useAuth() as { user?: { display_name?: string; avatar_url?: string } | null };

  return (
    <AppShell role="startup" userName={user?.display_name} userAvatarUrl={user?.avatar_url}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Startup workspace', href: '/startup/dashboard' },
            { label: 'Account Settings' },
          ]}
          title="Account Settings"
          subtitle="Manage your account details, privacy visibility and data requests."
        />
        <AccountSettings />
      </div>
    </AppShell>
  );
}
