'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AppShell,
  Badge,
  Button,
  Card,
  Icon,
  PageHeader,
  ToastProvider,
  useToast,
} from '@/components/ui/index';

interface PlanTier {
  id: string;
  name: string;
  role: string;
  monthlyPrice: string;
  annualPrice: string;
  status: string;
  subscribers: number;
  entitlements: string[];
  lastChanged: string;
}

const PLAN_CATALOG: PlanTier[] = [
  {
    id: 'plan_stu_starter',
    name: 'Startup Founder Starter',
    role: 'Startup Founder',
    monthlyPrice: '₹0',
    annualPrice: '₹0',
    status: 'Live',
    subscribers: 2840,
    entitlements: ['1 Active Data Room', 'Up to 3 Mentor Requests/mo', 'Basic Stage Toolkit', 'Access to Grants Directory'],
    lastChanged: '2026-10-15',
  },
  {
    id: 'plan_stu_growth',
    name: 'Startup Growth & Syndicate',
    role: 'Startup Founder',
    monthlyPrice: '₹4,999',
    annualPrice: '₹49,999',
    status: 'Live',
    subscribers: 580,
    entitlements: ['Unlimited Data Rooms', 'Priority Mentor Matching', 'Investor Pipeline CRM', 'Demo Day Priority'],
    lastChanged: '2026-10-20',
  },
  {
    id: 'plan_emp_growth',
    name: 'Employer Hiring Growth',
    role: 'Employer',
    monthlyPrice: '₹12,499',
    annualPrice: '₹1,24,999',
    status: 'Live',
    subscribers: 420,
    entitlements: ['10 Active Job Posts', 'Verified Employer Badge', 'AI Candidate Scorecards', 'Direct Messaging (50/mo)'],
    lastChanged: '2026-11-01',
  },
  {
    id: 'plan_emp_scale',
    name: 'Employer Enterprise Scale',
    role: 'Employer',
    monthlyPrice: '₹29,999',
    annualPrice: '₹2,99,999',
    status: 'Live',
    subscribers: 110,
    entitlements: ['Unlimited Job Posts', 'Dedicated Account Manager', 'ATS Webhook Integrations', 'Custom Scoring Rubrics'],
    lastChanged: '2026-09-12',
  },
  {
    id: 'plan_jsk_pro',
    name: 'Job Seeker Pro Career',
    role: 'Job Seeker',
    monthlyPrice: '₹499',
    annualPrice: '₹4,999',
    status: 'Live',
    subscribers: 3120,
    entitlements: ['Unlimited AI Mock Interviews', '5 Resume Builder Profiles', 'Featured Candidate Spotlight', 'Salary Benchmark Data'],
    lastChanged: '2026-10-05',
  },
  {
    id: 'plan_inv_syndicate',
    name: 'Accredited Investor Membership',
    role: 'Investor',
    monthlyPrice: '₹8,999',
    annualPrice: '₹89,999',
    status: 'Live',
    subscribers: 340,
    entitlements: ['Full Dealflow Access', 'Verified Startup Metric Rooms', 'One-Click Syndicate Pitch Invites', 'Direct Founder Chat'],
    lastChanged: '2026-08-22',
  },
];

function PlanEditorInner() {
  const params = useParams<{ id?: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const planId = params?.id || 'plan_emp_growth';
  const existing = PLAN_CATALOG.find((p) => p.id === planId) || PLAN_CATALOG[2];

  const [name, setName] = useState(existing.name);
  const [role, setRole] = useState(existing.role);
  const [monthlyPrice, setMonthlyPrice] = useState(existing.monthlyPrice);
  const [annualPrice, setAnnualPrice] = useState(existing.annualPrice);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    toast({ title: `Plan ${existing.id} updated successfully (Requires checker approval)` });
    setTimeout(() => {
      router.push('/admin/plans');
    }, 800);
  };

  return (
    <AppShell role="admin">
      <PageHeader
        breadcrumbs={[
          { label: 'Admin', href: '/admin/dashboard' },
          { label: 'Plans & Entitlements', href: '/admin/plans' },
          { label: existing.id },
        ]}
        title={`Edit Plan Tier: ${name}`}
        subtitle={`Plan ID: ${existing.id} · Status: ${existing.status}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/plans">
              <Button variant="ghost">
                <Icon name="chevronRight" size={14} className="rotate-180" />
                Back to Plans
              </Button>
            </Link>
            <Button variant="primary" onClick={handleSave}>
              <Icon name="done" size={14} />
              Save Plan (Maker-Checker)
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon name="plans" size={16} className="text-[var(--ink-3)]" />
                <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                  Plan parameters & pricing
                </h2>
              </div>
              <Badge variant="soft">{existing.status}</Badge>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-[13px]">
              <div>
                <label htmlFor="plan-name" className="mb-1.5 block font-medium text-[var(--ink)]">
                  Plan Display Title
                </label>
                <input
                  id="plan-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-10 w-full rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-[13px] text-[var(--ink)] focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="plan-monthly" className="mb-1.5 block font-medium text-[var(--ink)]">
                    Monthly Billing Price (INR)
                  </label>
                  <input
                    id="plan-monthly"
                    type="text"
                    value={monthlyPrice}
                    onChange={(e) => setMonthlyPrice(e.target.value)}
                    className="h-10 w-full rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-[13px] text-[var(--ink)] focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="plan-annual" className="mb-1.5 block font-medium text-[var(--ink)]">
                    Annual Billing Price (INR)
                  </label>
                  <input
                    id="plan-annual"
                    type="text"
                    value={annualPrice}
                    onChange={(e) => setAnnualPrice(e.target.value)}
                    className="h-10 w-full rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-[13px] text-[var(--ink)] focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="plan-role" className="mb-1.5 block font-medium text-[var(--ink)]">
                  Target Platform Role
                </label>
                <select
                  id="plan-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="h-10 w-full rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-[13px] text-[var(--ink)] focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:outline-none"
                >
                  <option value="Startup Founder">Startup Founder</option>
                  <option value="Employer">Employer</option>
                  <option value="Job Seeker">Job Seeker</option>
                  <option value="Investor">Investor</option>
                </select>
              </div>
            </form>
          </Card>

          <Card>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon name="deliverables" size={16} className="text-[var(--ink-3)]" />
                <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                  Entitlement quotas
                </h2>
              </div>
              <Button variant="light" onClick={() => toast({ title: 'Adding quota to plan' })}>
                <Icon name="add" size={14} />
                Add Quota
              </Button>
            </div>
            <div className="space-y-2 text-[13px]">
              {existing.entitlements.map((ent) => (
                <div
                  key={ent}
                  className="flex items-center justify-between rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3.5 py-2.5"
                >
                  <span className="font-medium text-[var(--ink)]">{ent}</span>
                  <Badge variant="soft">Active Entitlement</Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 font-heading text-[16px] font-semibold text-[var(--ink)]">
              Plan lifecycle & subscribers
            </h2>
            <div className="space-y-2.5 text-[13px]">
              <div className="flex justify-between border-b border-[var(--line-soft)] py-2">
                <span className="text-[var(--ink-3)]">Active Subscribers</span>
                <span className="font-semibold text-[var(--ink)]">
                  {existing.subscribers.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between border-b border-[var(--line-soft)] py-2">
                <span className="text-[var(--ink-3)]">Tax Treatment</span>
                <span className="font-medium text-[var(--ink)]">18% GST Added at Checkout</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-[var(--ink-3)]">Last Version Change</span>
                <span className="font-mono text-[var(--ink)]">{existing.lastChanged}</span>
              </div>
            </div>
          </Card>

          <Card variant="warn">
            <div className="flex items-start gap-2.5 text-[12px]">
              <Icon name="warning" size={16} className="mt-0.5 shrink-0 text-[var(--ink)]" />
              <div>
                <p className="font-semibold text-[var(--ink)]">Maker-Checker safeguard</p>
                <p className="mt-1 leading-relaxed text-[var(--ink-2)]">
                  Price changes, quota adjustments, and cancellations are staged for dual-control approval by a second authorized finance supervisor before going live.
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

export default function PlanEditorPage() {
  return (
    <ToastProvider>
      <PlanEditorInner />
    </ToastProvider>
  );
}
