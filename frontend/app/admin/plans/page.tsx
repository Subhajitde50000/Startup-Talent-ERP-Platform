'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AppShell,
  Badge,
  Button,
  Card,
  EmptyState,
  FilterChips,
  Icon,
  PageHeader,
  ToastProvider,
  useToast,
} from '@/components/ui/index';

type PlansTab = 'catalog' | 'entitlements' | 'promotions' | 'commissions';

interface PlanTier {
  id: string;
  name: string;
  role: string;
  type: string;
  monthlyPrice: string;
  annualPrice: string;
  status: string;
  subscribers: number;
  entitlements: string[];
  lastChanged: string;
}

interface EntitlementDef {
  key: string;
  name: string;
  category: string;
  unit: string;
  defaultStarter: number;
  defaultGrowth: number;
  defaultScale: number;
}

interface PromotionCode {
  code: string;
  discount: string;
  applicableRoles: string;
  validUntil: string;
  usageCount: number;
  status: string;
}

const INITIAL_PLANS: PlanTier[] = [
  {
    id: 'plan_stu_starter',
    name: 'Startup Founder Starter',
    role: 'Startup Founder',
    type: 'Subscription',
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
    type: 'Subscription',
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
    type: 'Subscription',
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
    type: 'Subscription',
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
    type: 'Subscription',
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
    type: 'Subscription',
    monthlyPrice: '₹8,999',
    annualPrice: '₹89,999',
    status: 'Live',
    subscribers: 340,
    entitlements: ['Full Dealflow Access', 'Verified Startup Metric Rooms', 'One-Click Syndicate Pitch Invites', 'Direct Founder Chat'],
    lastChanged: '2026-08-22',
  },
];

const INITIAL_ENTITLEMENTS: EntitlementDef[] = [
  { key: 'employer.activeJobs', name: 'Active Job Postings Limit', category: 'Recruitment', unit: 'posts', defaultStarter: 1, defaultGrowth: 10, defaultScale: 999 },
  { key: 'jobseeker.aiPracticeMonthly', name: 'Monthly AI Mock Interview Drills', category: 'Interview Trainer', unit: 'sessions', defaultStarter: 3, defaultGrowth: 20, defaultScale: 999 },
  { key: 'startup.dataRoomLimit', name: 'Investor Data Room Slots', category: 'Fundraising', unit: 'rooms', defaultStarter: 1, defaultGrowth: 5, defaultScale: 999 },
  { key: 'mentor.sessionCommission', name: 'Platform Commission Retained', category: 'Monetization', unit: '%', defaultStarter: 15, defaultGrowth: 12, defaultScale: 10 },
  { key: 'employer.directMessages', name: 'Direct Outreach Message Quota', category: 'Outreach', unit: 'messages/mo', defaultStarter: 5, defaultGrowth: 50, defaultScale: 500 },
];

const INITIAL_PROMOTIONS: PromotionCode[] = [
  { code: 'DPIIT_STARTUP', discount: '50% OFF Annual', applicableRoles: 'Startup Founder', validUntil: '2026-12-31', usageCount: 142, status: 'Active' },
  { code: 'CAMPUS_2026', discount: 'Free 3 Months Pro', applicableRoles: 'Job Seeker', validUntil: '2026-11-30', usageCount: 680, status: 'Active' },
  { code: 'EARLY_EMPLOYER', discount: '20% OFF Growth', applicableRoles: 'Employer', validUntil: '2026-12-15', usageCount: 88, status: 'Active' },
];

function AdminPlansInner() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<PlansTab>('catalog');
  const [roleFilter, setRoleFilter] = useState('all');

  const filteredPlans = useMemo(() => {
    if (roleFilter === 'all') return INITIAL_PLANS;
    return INITIAL_PLANS.filter((p) => p.role.toLowerCase().includes(roleFilter.toLowerCase()));
  }, [roleFilter]);

  return (
    <AppShell role="admin">
      <PageHeader
        breadcrumbs={[
          { label: 'Admin', href: '/admin/dashboard' },
          { label: 'Plans & Entitlements' },
        ]}
        title="Plans, Pricing & Feature Entitlements"
        subtitle="Single catalog defining customer subscriptions, quotas, price books, and platform commission schedules."
        actions={
          <Link href="/admin/plans/new">
            <Button variant="primary">
              <Icon name="add" size={14} />
              Create New Plan
            </Button>
          </Link>
        }
      />

      <FilterChips
        ariaLabel="Plans sections"
        value={activeTab}
        onChange={(v) => setActiveTab(v as PlansTab)}
        options={[
          { value: 'catalog', label: 'Plan Catalog', count: INITIAL_PLANS.length },
          { value: 'entitlements', label: 'Entitlements & Limits', count: INITIAL_ENTITLEMENTS.length },
          { value: 'promotions', label: 'Promotions & Vouchers', count: INITIAL_PROMOTIONS.length },
          { value: 'commissions', label: 'Commissions & Fees' },
        ]}
      />

      {activeTab === 'catalog' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <FilterChips
              ariaLabel="Filter plans by role"
              value={roleFilter}
              onChange={setRoleFilter}
              options={[
                { value: 'all', label: 'All Roles' },
                { value: 'Startup', label: 'Startup' },
                { value: 'Employer', label: 'Employer' },
                { value: 'Job Seeker', label: 'Job Seeker' },
                { value: 'Investor', label: 'Investor' },
              ]}
            />
            <span className="text-[12px] text-[var(--ink-3)]">
              {filteredPlans.length} plans in catalog
            </span>
          </div>

          {filteredPlans.length === 0 ? (
            <EmptyState
              icon="plans"
              title="No plans for this role"
              description="Reset the role filter to view all subscription tiers."
              actionLabel="Show all plans"
              onAction={() => setRoleFilter('all')}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredPlans.map((plan) => (
                <Card key={plan.id} className="flex flex-col justify-between gap-4">
                  <div>
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <Badge variant="neutral">{plan.role}</Badge>
                      <Badge variant="soft">{plan.status}</Badge>
                    </div>
                    <h2 className="font-heading text-[17px] font-semibold text-[var(--ink)]">
                      {plan.name}
                    </h2>
                    <div className="mt-1.5 flex items-baseline gap-2">
                      <span className="text-[22px] font-semibold text-[var(--ink)]">
                        {plan.monthlyPrice}
                      </span>
                      <span className="text-[12px] text-[var(--ink-3)]">/ month</span>
                      <span className="text-[12px] text-[var(--ink-4)]">({plan.annualPrice}/yr)</span>
                    </div>

                    <div className="mt-4 space-y-1.5 border-t border-[var(--line-soft)] pt-3">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-3)]">
                        Included Quotas
                      </p>
                      {plan.entitlements.map((ent) => (
                        <div key={ent} className="flex items-start gap-2 text-[12px] text-[var(--ink-2)]">
                          <Icon name="done" size={14} className="mt-0.5 shrink-0 text-[var(--ink)]" />
                          <span>{ent}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--line-soft)] pt-3 text-[12px]">
                    <span className="text-[var(--ink-3)]">
                      Subscribers:{' '}
                      <strong className="text-[var(--ink)]">{plan.subscribers.toLocaleString()}</strong>
                    </span>
                    <Link
                      href={`/admin/plans/${plan.id}`}
                      className="inline-flex items-center gap-1 font-semibold text-[var(--ink)] underline-offset-4 hover:underline"
                    >
                      Edit Tier
                      <Icon name="edit" size={13} />
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'entitlements' && (
        <Card>
          <div className="mb-3">
            <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
              Global platform entitlement definitions
            </h2>
            <p className="text-[12px] text-[var(--ink-3)]">
              Feature quota keys enforced across Starter, Growth, and Scale tiers.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[var(--line)] text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Entitlement Key</th>
                  <th className="px-3 py-2 font-medium">Feature Name</th>
                  <th className="px-3 py-2 font-medium">Category</th>
                  <th className="px-3 py-2 font-medium">Starter</th>
                  <th className="px-3 py-2 font-medium">Growth</th>
                  <th className="py-2 pl-3 font-medium">Scale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line-soft)]">
                {INITIAL_ENTITLEMENTS.map((ent) => (
                  <tr key={ent.key} className="hover:bg-[var(--surface-soft)]">
                    <td className="py-2.5 pr-3 font-mono text-[12px] font-medium text-[var(--ink)]">
                      {ent.key}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--ink)]">{ent.name}</td>
                    <td className="px-3 py-2.5 text-[var(--ink-2)]">{ent.category}</td>
                    <td className="px-3 py-2.5 text-[var(--ink-2)]">
                      {ent.defaultStarter} {ent.unit}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-[var(--ink)]">
                      {ent.defaultGrowth} {ent.unit}
                    </td>
                    <td className="py-2.5 pl-3 font-semibold text-[var(--ink)]">
                      {ent.defaultScale === 999 ? 'Unlimited' : `${ent.defaultScale} ${ent.unit}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'promotions' && (
        <Card>
          <div className="mb-3">
            <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
              Active promotion codes & vouchers
            </h2>
            <p className="text-[12px] text-[var(--ink-3)]">
              Discount codes applicable at checkout across eligible roles.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[var(--line)] text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Coupon Code</th>
                  <th className="px-3 py-2 font-medium">Discount Offer</th>
                  <th className="px-3 py-2 font-medium">Target Role</th>
                  <th className="px-3 py-2 font-medium">Validity</th>
                  <th className="px-3 py-2 font-medium">Redemptions</th>
                  <th className="py-2 pl-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line-soft)]">
                {INITIAL_PROMOTIONS.map((pr) => (
                  <tr key={pr.code} className="hover:bg-[var(--surface-soft)]">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--ink)]">{pr.code}</td>
                    <td className="px-3 py-2.5 font-medium text-[var(--ink)]">{pr.discount}</td>
                    <td className="px-3 py-2.5 text-[var(--ink-2)]">{pr.applicableRoles}</td>
                    <td className="px-3 py-2.5 text-[var(--ink-3)]">{pr.validUntil}</td>
                    <td className="px-3 py-2.5 font-medium text-[var(--ink)]">{pr.usageCount}</td>
                    <td className="py-2.5 pl-3">
                      <Badge variant="soft">{pr.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'commissions' && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                Platform commission & take rates
              </h2>
              <p className="text-[12px] text-[var(--ink-3)]">
                Standard platform service commission automatically withheld prior to mentor escrow settlement.
              </p>
            </div>
            <Button
              variant="light"
              onClick={() => toast({ title: 'Commission schedule modification requires dual-control' })}
            >
              Propose Rate Change (Dual-Control)
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] p-4">
              <p className="text-[12px] text-[var(--ink-3)]">Mentor Advisory Sessions</p>
              <p className="mt-1 font-heading text-[24px] font-semibold text-[var(--ink)]">15.0%</p>
              <p className="mt-1 text-[12px] text-[var(--ink-3)]">
                Default take-rate on completed video 1-on-1s
              </p>
            </div>
            <div className="rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] p-4">
              <p className="text-[12px] text-[var(--ink-3)]">Featured Employer Job Listing</p>
              <p className="mt-1 font-heading text-[24px] font-semibold text-[var(--ink)]">₹1,999</p>
              <p className="mt-1 text-[12px] text-[var(--ink-3)]">
                Add-on placement for 14-day highlight
              </p>
            </div>
            <div className="rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] p-4">
              <p className="text-[12px] text-[var(--ink-3)]">Candidate Fast-Track Rubric Review</p>
              <p className="mt-1 font-heading text-[24px] font-semibold text-[var(--ink)]">₹499</p>
              <p className="mt-1 text-[12px] text-[var(--ink-3)]">
                Human senior engineer audit request fee
              </p>
            </div>
          </div>
        </Card>
      )}
    </AppShell>
  );
}

export default function AdminPlansPage() {
  return (
    <ToastProvider>
      <AdminPlansInner />
    </ToastProvider>
  );
}
