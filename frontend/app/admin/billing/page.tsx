'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  Drawer,
  EmptyState,
  FilterChips,
  Icon,
  PageHeader,
  StatCard,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import type { IconName } from '@/lib/icons';
import { downloadCsv, todayStamp } from '@/lib/export-utils';

type BillingTab = 'overview' | 'payments' | 'dunning' | 'reconciliation';
type RangeKey = '7d' | '30d' | '90d' | 'quarter';

interface BillingKpi {
  label: string;
  value: string;
  hint: string;
  icon: IconName;
}

interface BillingAlert {
  id: string;
  title: string;
  detail: string;
  action: string;
}

interface PaymentRecord {
  id: string;
  org: string;
  type: string;
  amount: string;
  method: string;
  status: 'Succeeded' | 'Failed' | 'Refunded';
  date: string;
  gatewayId: string;
}

interface DunningItem {
  id: string;
  org: string;
  plan: string;
  amount: string;
  attempt: string;
  nextTry: string;
  reason: string;
}

interface ReconciliationItem {
  id: string;
  date: string;
  gateway: string;
  gatewayTotal: string;
  ledgerTotal: string;
  status: 'Matched' | 'Pending';
}

const MONEY_TABS: { value: BillingTab; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'payments', label: 'Payments' },
  { value: 'dunning', label: 'Dunning & Failed' },
  { value: 'reconciliation', label: 'Reconciliation' },
];

const RANGE_FILTERS: { value: RangeKey; label: string }[] = [
  { value: '7d', label: 'Last 7d' },
  { value: '30d', label: 'Last 30d' },
  { value: '90d', label: 'Last 90d' },
  { value: 'quarter', label: 'This quarter' },
];

const KPIS: BillingKpi[] = [
  { label: 'Gross Volume (MTD)', value: '₹42.8L', hint: '+18.4% vs last month', icon: 'revenue' },
  { label: 'Net Revenue', value: '₹8.12L', hint: '18.9% take rate avg', icon: 'billing' },
  { label: 'Failed Payments (7d)', value: '14', hint: '₹1.24L in dunning', icon: 'warning' },
  { label: 'Pending Payouts', value: '₹6.40L', hint: '8 mentor batches ready', icon: 'commitments' },
];

const ALERTS: BillingAlert[] = [
  {
    id: 'alt_1',
    title: 'Razorpay webhook latency spike',
    detail: '2 subscription renewals awaiting confirmation',
    action: 'Reconcile now',
  },
  {
    id: 'alt_2',
    title: '14 failed renewals in grace period',
    detail: '4 accounts enter read-only tomorrow',
    action: 'Open dunning queue',
  },
];

const PAYMENTS: PaymentRecord[] = [
  {
    id: 'pay_9841',
    org: 'Aarav Labs Pvt Ltd',
    type: 'Startup Pro Plan',
    amount: '₹4,999',
    method: 'UPI · Razorpay',
    status: 'Succeeded',
    date: 'Today · 10:14',
    gatewayId: 'pay_Q7mK2x9P1a',
  },
  {
    id: 'pay_9840',
    org: 'Mehta Ventures',
    type: 'Investor Syndicate Tier',
    amount: '₹24,999',
    method: 'Corp Card · Stripe',
    status: 'Succeeded',
    date: 'Today · 09:42',
    gatewayId: 'ch_3Q8xL29Km',
  },
  {
    id: 'pay_9839',
    org: 'FinStack Technologies',
    type: 'Employer Growth Seat x5',
    amount: '₹12,495',
    method: 'Card · Razorpay',
    status: 'Failed',
    date: 'Today · 08:19',
    gatewayId: 'pay_Q7j9Lm1Zp',
  },
  {
    id: 'pay_9838',
    org: 'Vikram Singh (Mentor)',
    type: 'Session Payout Fee',
    amount: '₹1,200',
    method: 'Platform Ledger',
    status: 'Succeeded',
    date: 'Yesterday · 18:50',
    gatewayId: 'led_88412',
  },
  {
    id: 'pay_9837',
    org: 'Kinetix AI',
    type: 'Job Spotlight Add-on',
    amount: '₹3,999',
    method: 'Netbanking · Razorpay',
    status: 'Refunded',
    date: 'Yesterday · 14:11',
    gatewayId: 'pay_Q7h1Wx0Lm',
  },
];

const DUNNING_QUEUE: DunningItem[] = [
  {
    id: 'dun_41',
    org: 'FinStack Technologies',
    plan: 'Employer Growth',
    amount: '₹12,495',
    attempt: 'Attempt 2 of 4',
    nextTry: 'Tomorrow · 09:00',
    reason: 'Card limit exceeded',
  },
  {
    id: 'dun_40',
    org: 'NovaHealth Diagnostics',
    plan: 'Startup Pro',
    amount: '₹4,999',
    attempt: 'Attempt 3 of 4',
    nextTry: 'In 2 days',
    reason: 'UPI mandate paused',
  },
  {
    id: 'dun_39',
    org: 'BrightHire Recruiting',
    plan: 'Employer Scale',
    amount: '₹29,999',
    attempt: 'Attempt 1 of 4',
    nextTry: 'In 3 days',
    reason: 'Do not honor (issuer)',
  },
];

const RECONCILIATION: ReconciliationItem[] = [
  {
    id: 'rec_18',
    date: 'Today',
    gateway: 'Razorpay',
    gatewayTotal: '₹3,18,450',
    ledgerTotal: '₹3,18,450',
    status: 'Matched',
  },
  {
    id: 'rec_17',
    date: 'Yesterday',
    gateway: 'Razorpay',
    gatewayTotal: '₹6,42,100',
    ledgerTotal: '₹6,37,101',
    status: 'Pending',
  },
  {
    id: 'rec_16',
    date: 'Yesterday',
    gateway: 'Stripe',
    gatewayTotal: '₹1,84,000',
    ledgerTotal: '₹1,84,000',
    status: 'Matched',
  },
];

function paymentBadgeVariant(status: PaymentRecord['status']): 'soft' | 'warn' | 'neutral' {
  if (status === 'Succeeded') return 'soft';
  if (status === 'Failed') return 'warn';
  return 'neutral';
}

function AdminBillingInner({ initialTab = 'overview' }: { initialTab?: BillingTab }) {
  const { toast } = useToast();
  const [tab, setTab] = useState<BillingTab>(initialTab);
  const [range, setRange] = useState<RangeKey>('30d');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentRecord['status']>('all');
  const [query, setQuery] = useState('');
  const [selectedPayment, setSelectedPayment] = useState<PaymentRecord | null>(null);

  const filteredPayments = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PAYMENTS.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return `${p.id} ${p.org} ${p.type} ${p.gatewayId}`.toLowerCase().includes(q);
    });
  }, [statusFilter, query]);

  return (
    <AppShell role="admin">
      <PageHeader
        breadcrumbs={[{ label: 'Admin', href: '/admin/dashboard' }, { label: 'Billing & Ledger' }]}
        title="Billing & Ledger"
        subtitle="Platform collections, subscription renewals, dunning queue, and gateway reconciliation."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/payouts">
              <Button variant="ghost">
                <Icon name="commitments" size={14} />
                Payouts & Escrow
              </Button>
            </Link>
            <Button
              variant="light"
              disabled={filteredPayments.length === 0}
              onClick={() => {
                downloadCsv(
                  `billing-payments-${todayStamp()}.csv`,
                  ['Payment ID', 'Organization', 'Type', 'Amount', 'Method', 'Status', 'Date', 'Gateway ID'],
                  filteredPayments.map((p) => [
                    p.id,
                    p.org,
                    p.type,
                    p.amount,
                    p.method,
                    p.status,
                    p.date,
                    p.gatewayId,
                  ]),
                );
                toast({ title: `Exported ${filteredPayments.length} payment record${filteredPayments.length === 1 ? '' : 's'}.` });
              }}
            >
              <Icon name="download" size={14} />
              Export CSV
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterChips
          ariaLabel="Billing views"
          value={tab}
          onChange={(v) => setTab(v as BillingTab)}
          options={MONEY_TABS.map((t) => ({
            value: t.value,
            label: t.label,
            count:
              t.value === 'payments'
                ? PAYMENTS.length
                : t.value === 'dunning'
                  ? DUNNING_QUEUE.length
                  : undefined,
          }))}
        />
        <FilterChips
          ariaLabel="Time range"
          value={range}
          onChange={(v) => setRange(v as RangeKey)}
          options={RANGE_FILTERS}
        />
      </div>

      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {KPIS.map((k) => (
              <StatCard key={k.label} label={k.label} value={k.value} hint={k.hint} icon={k.icon} />
            ))}
          </div>

          <div className="space-y-2.5">
            {ALERTS.map((a) => (
              <Banner
                key={a.id}
                action={
                  <Button
                    variant="light"
                    onClick={() => setTab(a.id === 'alt_1' ? 'reconciliation' : 'dunning')}
                  >
                    {a.action}
                  </Button>
                }
              >
                <span className="font-semibold text-[var(--ink)]">{a.title}</span>
                <span className="mx-1.5 text-[var(--ink-4)]">·</span>
                <span className="text-[var(--ink-2)]">{a.detail}</span>
              </Banner>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                    Recent transactions
                  </h2>
                  <p className="text-[12px] text-[var(--ink-3)]">
                    Latest gateway settlements and ledger entries.
                  </p>
                </div>
                <Button variant="ghost" onClick={() => setTab('payments')}>
                  View all
                  <Icon name="next" size={14} />
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-[var(--line)] text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Organization</th>
                      <th className="px-3 py-2 font-medium">Plan / Item</th>
                      <th className="px-3 py-2 font-medium">Amount</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="py-2 pl-3 font-medium">When</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line-soft)]">
                    {PAYMENTS.map((p) => (
                      <tr
                        key={p.id}
                        onClick={() => setSelectedPayment(p)}
                        className="cursor-pointer transition-colors hover:bg-[var(--surface-soft)]"
                      >
                        <td className="py-2.5 pr-3 font-medium text-[var(--ink)]">{p.org}</td>
                        <td className="px-3 py-2.5 text-[var(--ink-2)]">{p.type}</td>
                        <td className="px-3 py-2.5 font-semibold text-[var(--ink)]">{p.amount}</td>
                        <td className="px-3 py-2.5">
                          <Badge variant={paymentBadgeVariant(p.status)}>{p.status}</Badge>
                        </td>
                        <td className="py-2.5 pl-3 text-[12px] text-[var(--ink-3)]">{p.date}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                  Money shortcuts
                </h2>
                <Icon name="plans" size={16} className="text-[var(--ink-3)]" />
              </div>
              <div className="space-y-2.5 text-[13px]">
                <Link
                  href="/admin/payouts"
                  className="flex items-center justify-between rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3.5 py-2.5 transition-colors hover:border-[var(--ink-3)]"
                >
                  <div>
                    <p className="font-semibold text-[var(--ink)]">Payouts & Escrow</p>
                    <p className="text-[12px] text-[var(--ink-3)]">Mentor batches, refunds, tax docs</p>
                  </div>
                  <Icon name="chevronRight" size={16} className="text-[var(--ink-3)]" />
                </Link>
                <Link
                  href="/admin/plans"
                  className="flex items-center justify-between rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3.5 py-2.5 transition-colors hover:border-[var(--ink-3)]"
                >
                  <div>
                    <p className="font-semibold text-[var(--ink)]">Plans & Entitlements</p>
                    <p className="text-[12px] text-[var(--ink-3)]">Pricing tiers, promos, commissions</p>
                  </div>
                  <Icon name="chevronRight" size={16} className="text-[var(--ink-3)]" />
                </Link>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === 'payments' && (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Icon
                name="search"
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)]"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search organization, ID, or gateway ref…"
                aria-label="Search payments"
                className="h-9 w-full rounded-[var(--r-pill)] border border-[var(--line)] bg-[var(--surface-soft)] pl-9 pr-3 text-[13px] text-[var(--ink)] placeholder:text-[var(--ink-4)] focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:outline-none"
              />
            </div>
            <FilterChips
              ariaLabel="Payment status filter"
              value={statusFilter}
              onChange={(v) => setStatusFilter(v as 'all' | PaymentRecord['status'])}
              options={[
                { value: 'all', label: 'All' },
                { value: 'Succeeded', label: 'Succeeded' },
                { value: 'Failed', label: 'Failed' },
                { value: 'Refunded', label: 'Refunded' },
              ]}
            />
          </div>

          {filteredPayments.length === 0 ? (
            <EmptyState
              icon="billing"
              title="No matching payments"
              description="Clear your search or status filter to view all gateway transactions."
              actionLabel="Reset filters"
              onAction={() => {
                setQuery('');
                setStatusFilter('all');
              }}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[var(--line)] text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Payment ID</th>
                    <th className="px-3 py-2 font-medium">Organization</th>
                    <th className="px-3 py-2 font-medium">Item</th>
                    <th className="px-3 py-2 font-medium">Amount</th>
                    <th className="px-3 py-2 font-medium">Method</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="py-2 pl-3 font-medium">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line-soft)]">
                  {filteredPayments.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedPayment(p)}
                      className="cursor-pointer transition-colors hover:bg-[var(--surface-soft)]"
                    >
                      <td className="py-2.5 pr-3 font-mono text-[12px] text-[var(--ink-2)]">{p.id}</td>
                      <td className="px-3 py-2.5 font-medium text-[var(--ink)]">{p.org}</td>
                      <td className="px-3 py-2.5 text-[var(--ink-2)]">{p.type}</td>
                      <td className="px-3 py-2.5 font-semibold text-[var(--ink)]">{p.amount}</td>
                      <td className="px-3 py-2.5 text-[var(--ink-2)]">{p.method}</td>
                      <td className="px-3 py-2.5">
                        <Badge variant={paymentBadgeVariant(p.status)}>{p.status}</Badge>
                      </td>
                      <td className="py-2.5 pl-3 text-[12px] text-[var(--ink-3)]">{p.date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'dunning' && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                Failed renewals & retry queue
              </h2>
              <p className="text-[12px] text-[var(--ink-3)]">
                Accounts in grace period before automatic downgrade to read-only.
              </p>
            </div>
            <Badge variant="warn">{DUNNING_QUEUE.length} in dunning</Badge>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[var(--line)] text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Organization</th>
                  <th className="px-3 py-2 font-medium">Plan</th>
                  <th className="px-3 py-2 font-medium">Amount</th>
                  <th className="px-3 py-2 font-medium">Attempt</th>
                  <th className="px-3 py-2 font-medium">Reason</th>
                  <th className="px-3 py-2 font-medium">Next Try</th>
                  <th className="py-2 pl-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line-soft)]">
                {DUNNING_QUEUE.map((d) => (
                  <tr key={d.id} className="hover:bg-[var(--surface-soft)]">
                    <td className="py-2.5 pr-3 font-medium text-[var(--ink)]">{d.org}</td>
                    <td className="px-3 py-2.5 text-[var(--ink-2)]">{d.plan}</td>
                    <td className="px-3 py-2.5 font-semibold text-[var(--ink)]">{d.amount}</td>
                    <td className="px-3 py-2.5 text-[var(--ink-2)]">{d.attempt}</td>
                    <td className="px-3 py-2.5 text-[var(--ink-3)]">{d.reason}</td>
                    <td className="px-3 py-2.5 text-[12px] text-[var(--ink-3)]">{d.nextTry}</td>
                    <td className="py-2.5 pl-3 text-right">
                      <Button
                        variant="light"
                        onClick={() => toast({ title: `Retry payment queued for ${d.org}` })}
                      >
                        Retry now
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {tab === 'reconciliation' && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                Gateway vs internal ledger
              </h2>
              <p className="text-[12px] text-[var(--ink-3)]">
                Daily settlement totals compared against platform ledger records.
              </p>
            </div>
            <Button
              variant="primary"
              onClick={() => toast({ title: 'Reconciliation run started across Razorpay & Stripe' })}
            >
              Run reconciliation
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[var(--line)] text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Gateway</th>
                  <th className="px-3 py-2 font-medium">Gateway Total</th>
                  <th className="px-3 py-2 font-medium">Ledger Total</th>
                  <th className="py-2 pl-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line-soft)]">
                {RECONCILIATION.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--surface-soft)]">
                    <td className="py-2.5 pr-3 font-medium text-[var(--ink)]">{r.date}</td>
                    <td className="px-3 py-2.5 text-[var(--ink-2)]">{r.gateway}</td>
                    <td className="px-3 py-2.5 font-semibold text-[var(--ink)]">{r.gatewayTotal}</td>
                    <td className="px-3 py-2.5 font-semibold text-[var(--ink)]">{r.ledgerTotal}</td>
                    <td className="py-2.5 pl-3">
                      <Badge variant={r.status === 'Matched' ? 'soft' : 'warn'}>{r.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Drawer
        open={Boolean(selectedPayment)}
        onOpenChange={(open) => {
          if (!open) setSelectedPayment(null);
        }}
        title={selectedPayment ? `Payment ${selectedPayment.id}` : 'Payment detail'}
        description={selectedPayment ? `${selectedPayment.org} · ${selectedPayment.type}` : undefined}
        footer={
          selectedPayment ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => setSelectedPayment(null)}>
                Close
              </Button>
              {selectedPayment.status === 'Succeeded' && (
                <Button
                  variant="light"
                  onClick={() => {
                    toast({ title: `Refund request queued for ${selectedPayment.id} (Maker-Checker)` });
                    setSelectedPayment(null);
                  }}
                >
                  Issue refund
                </Button>
              )}
            </div>
          ) : null
        }
      >
        {selectedPayment && (
          <div className="space-y-4 text-[13px]">
            <div className="grid grid-cols-2 gap-3 rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] p-3.5">
              <div>
                <p className="text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">Amount</p>
                <p className="mt-0.5 text-[18px] font-semibold text-[var(--ink)]">
                  {selectedPayment.amount}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">Status</p>
                <div className="mt-1">
                  <Badge variant={paymentBadgeVariant(selectedPayment.status)}>
                    {selectedPayment.status}
                  </Badge>
                </div>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">Method</p>
                <p className="mt-0.5 text-[var(--ink)]">{selectedPayment.method}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">Recorded</p>
                <p className="mt-0.5 text-[var(--ink)]">{selectedPayment.date}</p>
              </div>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">
                Gateway Reference
              </p>
              <p className="mt-1 font-mono text-[12px] text-[var(--ink)]">
                {selectedPayment.gatewayId}
              </p>
            </div>
          </div>
        )}
      </Drawer>
    </AppShell>
  );
}

export function AdminMoneyPage({ initialTab = 'overview' }: { initialTab?: BillingTab }) {
  return (
    <ToastProvider>
      <AdminBillingInner initialTab={initialTab} />
    </ToastProvider>
  );
}

export default function AdminBillingPage() {
  return <AdminMoneyPage initialTab="overview" />;
}
