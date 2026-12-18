'use client';

import React, { Suspense } from 'react';
import AccountSettings from '@/components/account-settings';
import { AppShell, Card, PageHeader } from '@/components/ui/index';
import { EmployerSettingsSkeletonContent } from './loading';

export default function EmployerSettingsPage() {
  return (
    <AppShell role="employer">
      <Suspense fallback={<EmployerSettingsSkeletonContent />}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <PageHeader
            breadcrumbs={[
              { label: 'Employer', href: '/employer/dashboard' },
              { label: 'Settings' },
            ]}
            title="Account Settings"
            subtitle="Manage your account details, privacy visibility and data requests."
          />

          <Card>
            <AccountSettings />
          </Card>
        </div>
      </Suspense>
    </AppShell>
  );
}
