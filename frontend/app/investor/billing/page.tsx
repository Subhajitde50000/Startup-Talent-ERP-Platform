'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import {
  AppShell,
  Card,
  EmptyState,
  PageHeader,
  Tabs,
  ToastProvider,
} from '@/components/ui/index';
import { InvestorBillingSkeleton } from './loading';

const BILLING_TABS = [
  {
    value: 'Plan',
    label: 'Plan',
    title: 'No active investor subscription',
    description: 'Investor membership plans and tier upgrades will appear here once billing is enabled for your account.',
    actionLabel: 'Browse startups',
    actionHref: '/investor/discover',
  },
  {
    value: 'Usage',
    label: 'Usage',
    title: 'No metered usage recorded',
    description: 'Saved search alerts, intro request limits, and active data room allocations are tracked here.',
    actionLabel: 'Open pipeline',
    actionHref: '/investor/pipeline',
  },
  {
    value: 'Invoices',
    label: 'Invoices',
    title: 'No invoices yet',
    description: 'Monthly and annual tax invoices will appear here once a paid subscription is active.',
    actionLabel: 'Review settings',
    actionHref: '/investor/settings',
  },
  {
    value: 'Payment methods',
    label: 'Payment methods',
    title: 'No payment methods saved',
    description: 'Saved cards or billing mandates for your investor workspace will appear here.',
    actionLabel: 'Open investor profile',
    actionHref: '/investor/profile',
  },
  {
    value: 'Billing details',
    label: 'Billing details',
    title: 'No billing entity configured',
    description: 'Add your firm legal name, GSTIN, and billing address once subscription billing is active.',
    actionLabel: 'Open settings',
    actionHref: '/investor/settings',
  },
];

function InvestorBillingContent() {
  const { user } = useAuth() as { user: { display_name?: string | null; avatar_url?: string | null } | null };
  const [tab, setTab] = useState('Plan');

  return (
    <AppShell
      role="investor"
      userName={user?.display_name || undefined}
      userAvatarUrl={user?.avatar_url || undefined}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Investor', href: '/investor/dashboard' },
            { label: 'Membership & billing' },
          ]}
          title="Membership & billing"
          subtitle="Manage your investor subscription plan, team seat allocation, invoices, and payment methods."
          actions={
            <Link href="/investor/settings" className="fm-btn fm-btn--ghost">
              Account settings
            </Link>
          }
        />

        <Tabs
          value={tab}
          onValueChange={setTab}
          items={BILLING_TABS.map((item) => ({
            value: item.value,
            label: item.label,
            content: (
              <Card variant="lg">
                <EmptyState
                  icon="billing"
                  title={item.title}
                  description={item.description}
                  actionLabel={item.actionLabel}
                  actionHref={item.actionHref}
                />
              </Card>
            ),
          }))}
        />
      </div>
    </AppShell>
  );
}

export default function InvestorBillingPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<AppShell role="investor"><InvestorBillingSkeleton /></AppShell>}>
        <InvestorBillingContent />
      </Suspense>
    </ToastProvider>
  );
}
