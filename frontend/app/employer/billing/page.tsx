'use client';

import React, { Suspense, useState } from 'react';
import {
  AppShell,
  Card,
  EmptyState,
  FilterChips,
  PageHeader,
  StatCard,
} from '@/components/ui/index';
import { EmployerBillingSkeletonContent } from './loading';

type BillingTab = 'Plan Tiers' | 'Invoices & Receipts' | 'Team Seats';

const BILLING_TABS: Array<{ value: BillingTab; label: string }> = [
  { value: 'Plan Tiers', label: 'Plan Tiers' },
  { value: 'Invoices & Receipts', label: 'Invoices & Receipts' },
  { value: 'Team Seats', label: 'Team Seats' },
];

function EmployerBillingContent() {
  const [activeTab, setActiveTab] = useState<BillingTab>('Plan Tiers');

  return (
    <AppShell role="employer">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Employer', href: '/employer/dashboard' },
            { label: 'Billing' },
          ]}
          title="Billing & Plan Management"
          subtitle="Subscription tiers, GST invoices, payment methods, and recruiter seat allocations."
        />

        <div className="fm-row">
          <div className="fm-col-4">
            <StatCard label="Current Plan" value="—" icon="plans" hint="Billing sync pending" />
          </div>
          <div className="fm-col-4">
            <StatCard label="Active Seats" value="—" icon="team" hint="Team seats" />
          </div>
          <div className="fm-col-4">
            <StatCard label="Invoices" value="—" icon="billing" hint="GST receipts" />
          </div>
        </div>

        <div>
          <FilterChips
            options={BILLING_TABS}
            value={activeTab}
            onChange={(v) => setActiveTab(v as BillingTab)}
            ariaLabel="Billing sections"
          />
        </div>

        <Card>
          {activeTab === 'Plan Tiers' && (
            <EmptyState
              icon="plans"
              title="Employer billing is not enabled yet"
              description="Subscription plans and payment methods will appear here once employer billing is connected."
              actionLabel="Back to Dashboard"
              actionHref="/employer/dashboard"
            />
          )}
          {activeTab === 'Invoices & Receipts' && (
            <EmptyState
              icon="billing"
              title="No invoices yet"
              description="GST invoices and payment receipts will appear here after your first billing cycle."
              actionLabel="Back to Dashboard"
              actionHref="/employer/dashboard"
            />
          )}
          {activeTab === 'Team Seats' && (
            <EmptyState
              icon="team"
              title="No recruiter seats configured"
              description="Manage team members and permissions from your employer settings."
              actionLabel="Open Settings"
              actionHref="/employer/settings"
            />
          )}
        </Card>
      </div>
    </AppShell>
  );
}

export default function EmployerBillingPage() {
  return (
    <Suspense fallback={<EmployerBillingSkeletonContent />}>
      <EmployerBillingContent />
    </Suspense>
  );
}
