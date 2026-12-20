'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AppShell,
  Badge,
  Button,
  Card,
  FilterChips,
  Icon,
  PageHeader,
  StatCard,
  ToastProvider,
  useToast,
} from '@/components/ui/index';

import { downloadCsv, todayStamp } from '@/lib/export-utils';

type PayoutTab = 'batches' | 'refunds' | 'holds' | 'tax';

interface PayoutBatch {
  id: string;
  cycle: string;
  beneficiaries: number;
  grossAmount: string;
  commission: string;
  netPayable: string;
  status: string;
  createdBy: string;
  createdAt: string;
}

interface RefundRequest {
  id: string;
  orderId: string;
  org: string;
  amount: string;
  reason: string;
  requestedBy: string;
  status: string;
}

interface HoldItem {
  id: string;
  beneficiary: string;
  role: string;
  heldAmount: string;
  reason: string;
  holdDate: string;
  status: string;
}

const INITIAL_BATCHES: PayoutBatch[] = [
  {
    id: 'bat_2026_11_w1',
    cycle: 'Nov 1 – Nov 7, 2026',
    beneficiaries: 42,
    grossAmount: '₹4,80,000',
    commission: '₹72,000',
    netPayable: '₹4,08,000',
    status: 'Awaiting Checker',
    createdBy: 'Kavita Menon (Finance)',
    createdAt: '2026-11-08 09:30',
  },
  {
    id: 'bat_2026_10_w4',
    cycle: 'Oct 25 – Oct 31, 2026',
    beneficiaries: 38,
    grossAmount: '₹4,12,000',
    commission: '₹61,800',
    netPayable: '₹3,50,200',
    status: 'Disbursed (NEFT)',
    createdBy: 'Kavita Menon (Finance)',
    createdAt: '2026-11-01 10:15',
  },
  {
    id: 'bat_2026_10_w3',
    cycle: 'Oct 18 – Oct 24, 2026',
    beneficiaries: 35,
    grossAmount: '₹3,64,500',
    commission: '₹54,675',
    netPayable: '₹3,09,825',
    status: 'Disbursed (NEFT)',
    createdBy: 'Arjun Nair (Ops)',
    createdAt: '2026-10-25 11:00',
  },
];

const INITIAL_REFUNDS: RefundRequest[] = [
  {
    id: 'ref_8102',
    orderId: 'ord_9912',
    org: 'Apex Data Technologies',
    amount: '₹12,499',
    reason: 'Duplicate subscription billing charge',
    requestedBy: 'Support Desk (#TKT-104)',
    status: 'Pending Dual-Control',
  },
  {
    id: 'ref_8101',
    orderId: 'ord_9840',
    org: 'Mehta Ventures',
    amount: '₹4,999',
    reason: 'Cancelled spotlight add-on within 24h',
    requestedBy: 'Account Manager',
    status: 'Approved & Settled',
  },
];

const INITIAL_HOLDS: HoldItem[] = [
  {
    id: 'hld_402',
    beneficiary: 'Dr. Rajan Verma (Mentor)',
    role: 'Mentor',
    heldAmount: '₹42,000',
    reason: 'PAN & Bank IFSC verification pending update',
    holdDate: '2026-11-06',
    status: 'On Hold',
  },
  {
    id: 'hld_401',
    beneficiary: 'TechBridge Partners',
    role: 'Employer Partner',
    heldAmount: '₹18,500',
    reason: 'Chargeback dispute investigation',
    holdDate: '2026-11-02',
    status: 'Dispute Review',
  },
];

function AdminPayoutsInner() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<PayoutTab>('batches');
  const [batches, setBatches] = useState<PayoutBatch[]>(INITIAL_BATCHES);
  const [refunds, setRefunds] = useState<RefundRequest[]>(INITIAL_REFUNDS);
  const [holds, setHolds] = useState<HoldItem[]>(INITIAL_HOLDS);

  const handleApproveRefund = (id: string) => {
    setRefunds((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status: 'Approved & Settled' } : r)),
    );
    toast({ title: `Refund ${id} approved and queued for settlement` });
  };

  const handleReleaseHold = (id: string) => {
    setHolds((prev) => prev.filter((h) => h.id !== id));
    toast({ title: `Hold ${id} released to mentor payout queue` });
  };

  return (
    <AppShell role="admin">
      <PageHeader
        breadcrumbs={[
          { label: 'Admin', href: '/admin/dashboard' },
          { label: 'Billing & Ledger', href: '/admin/billing' },
          { label: 'Payouts & Escrow' },
        ]}
        title="Payouts, Refunds & Escrow"
        subtitle="Manage mentor escrow disbursements, dual-control refund approvals, holds, and TDS/GST filings."
        actions={
          <Button
            variant="light"
            disabled={batches.length === 0}
            onClick={() => {
              downloadCsv(
                `settlement-batches-${todayStamp()}.csv`,
                ['Batch ID', 'Cycle', 'Beneficiaries', 'Gross Amount', 'Commission', 'Net Payable', 'Status', 'Created By', 'Created At'],
                batches.map((b) => [
                  b.id,
                  b.cycle,
                  b.beneficiaries,
                  b.grossAmount,
                  b.commission,
                  b.netPayable,
                  b.status,
                  b.createdBy,
                  b.createdAt,
                ]),
              );
              toast({ title: `Exported ${batches.length} settlement batch${batches.length === 1 ? '' : 'es'}.` });
            }}
          >
            <Icon name="download" size={14} />
            Export Settlement CSV
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Next Payout Batch" value="₹4.08L" hint="42 beneficiaries · Nov W1" icon="commitments" />
        <StatCard label="Active Holds" value="₹60,500" hint={`${holds.length} accounts held`} icon="warning" />
        <StatCard
          label="Pending Refunds"
          value={String(refunds.filter((r) => r.status.includes('Pending')).length)}
          hint="Maker-checker required"
          icon="billing"
        />
        <StatCard label="TDS Withheld (MTD)" value="₹48,200" hint="10% Sec 194J compliant" icon="policies" />
      </div>

      <FilterChips
        ariaLabel="Payout sections"
        value={activeTab}
        onChange={(v) => setActiveTab(v as PayoutTab)}
        options={[
          { value: 'batches', label: 'Payout Batches', count: batches.length },
          {
            value: 'refunds',
            label: 'Refund Queue',
            count: refunds.filter((r) => r.status.includes('Pending')).length,
          },
          { value: 'holds', label: 'Holds & Reserves', count: holds.length },
          { value: 'tax', label: 'Tax & Invoices' },
        ]}
      />

      {activeTab === 'batches' && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                Mentor & partner escrow batches
              </h2>
              <p className="text-[12px] text-[var(--ink-3)]">
                Weekly disbursement cycles requiring dual-control checker approval.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[var(--line)] text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Batch ID</th>
                  <th className="px-3 py-2 font-medium">Cycle</th>
                  <th className="px-3 py-2 font-medium">Beneficiaries</th>
                  <th className="px-3 py-2 font-medium">Gross</th>
                  <th className="px-3 py-2 font-medium">Net Payable</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="py-2 pl-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line-soft)]">
                {batches.map((b) => (
                  <tr key={b.id} className="hover:bg-[var(--surface-soft)]">
                    <td className="py-2.5 pr-3 font-mono text-[12px] text-[var(--ink-2)]">{b.id}</td>
                    <td className="px-3 py-2.5 font-medium text-[var(--ink)]">{b.cycle}</td>
                    <td className="px-3 py-2.5 text-[var(--ink-2)]">{b.beneficiaries} mentors</td>
                    <td className="px-3 py-2.5 text-[var(--ink-2)]">{b.grossAmount}</td>
                    <td className="px-3 py-2.5 font-semibold text-[var(--ink)]">{b.netPayable}</td>
                    <td className="px-3 py-2.5">
                      <Badge variant={b.status.includes('Awaiting') ? 'warn' : 'soft'}>
                        {b.status}
                      </Badge>
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <Link
                        href={`/admin/payouts/batches/${b.id}`}
                        className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--ink)] underline-offset-4 hover:underline"
                      >
                        Review batch
                        <Icon name="chevronRight" size={14} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'refunds' && (
        <Card>
          <div className="mb-3">
            <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
              Dual-control refund requests
            </h2>
            <p className="text-[12px] text-[var(--ink-3)]">
              Refunds raised by support or account managers require secondary finance approval.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[var(--line)] text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Refund ID</th>
                  <th className="px-3 py-2 font-medium">Organization</th>
                  <th className="px-3 py-2 font-medium">Amount</th>
                  <th className="px-3 py-2 font-medium">Reason</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="py-2 pl-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line-soft)]">
                {refunds.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--surface-soft)]">
                    <td className="py-2.5 pr-3 font-mono text-[12px] text-[var(--ink-2)]">{r.id}</td>
                    <td className="px-3 py-2.5 font-medium text-[var(--ink)]">{r.org}</td>
                    <td className="px-3 py-2.5 font-semibold text-[var(--ink)]">{r.amount}</td>
                    <td className="px-3 py-2.5 text-[var(--ink-2)]">{r.reason}</td>
                    <td className="px-3 py-2.5">
                      <Badge variant={r.status.includes('Pending') ? 'warn' : 'soft'}>
                        {r.status}
                      </Badge>
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {r.status.includes('Pending') ? (
                        <Button variant="primary" onClick={() => handleApproveRefund(r.id)}>
                          Approve & Settle
                        </Button>
                      ) : (
                        <span className="text-[12px] text-[var(--ink-3)]">Completed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'holds' && (
        <Card>
          <div className="mb-3">
            <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
              Held payouts & reserve accounts
            </h2>
            <p className="text-[12px] text-[var(--ink-3)]">
              Balances paused for KYC, bank detail verification, or chargeback review.
            </p>
          </div>
          {holds.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-[var(--ink-3)]">
              No active holds remaining.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[var(--line)] text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Beneficiary</th>
                    <th className="px-3 py-2 font-medium">Role</th>
                    <th className="px-3 py-2 font-medium">Held Amount</th>
                    <th className="px-3 py-2 font-medium">Reason</th>
                    <th className="px-3 py-2 font-medium">Since</th>
                    <th className="py-2 pl-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line-soft)]">
                  {holds.map((h) => (
                    <tr key={h.id} className="hover:bg-[var(--surface-soft)]">
                      <td className="py-2.5 pr-3 font-medium text-[var(--ink)]">{h.beneficiary}</td>
                      <td className="px-3 py-2.5 text-[var(--ink-2)]">{h.role}</td>
                      <td className="px-3 py-2.5 font-semibold text-[var(--ink)]">{h.heldAmount}</td>
                      <td className="px-3 py-2.5 text-[var(--ink-2)]">{h.reason}</td>
                      <td className="px-3 py-2.5 text-[12px] text-[var(--ink-3)]">{h.holdDate}</td>
                      <td className="py-2.5 pl-3 text-right">
                        <Button variant="light" onClick={() => handleReleaseHold(h.id)}>
                          Release Hold
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {activeTab === 'tax' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                GST & Tax Compliance
              </h2>
              <Badge variant="soft">Compliant</Badge>
            </div>
            <p className="mb-4 text-[13px] text-[var(--ink-2)]">
              Automated TDS deductions (10% Sec 194J) on mentor advisory earnings and 18% GST on platform service commissions.
            </p>
            <Button
              variant="light"
              disabled={batches.length === 0}
              onClick={() => {
                downloadCsv(
                  `tds-gst-summary-${todayStamp()}.csv`,
                  ['Batch ID', 'Cycle', 'Gross Amount', 'Platform Commission', 'Net Payable', 'Status'],
                  batches.map((b) => [b.id, b.cycle, b.grossAmount, b.commission, b.netPayable, b.status]),
                );
                toast({ title: 'TDS/GST summary CSV downloaded.' });
              }}
            >
              <Icon name="download" size={14} />
              Download Quarterly TDS/GST Statement
            </Button>
          </Card>

          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                Invoice Ledger & Receipts
              </h2>
              <Icon name="documents" size={16} className="text-[var(--ink-3)]" />
            </div>
            <p className="mb-4 text-[13px] text-[var(--ink-2)]">
              Sequential tax invoices issued for all SaaS subscriptions, employer seat packages, and add-on credits.
            </p>
            <Button variant="ghost" disabled>
              <Icon name="download" size={14} />
              Bulk PDF Archive (Coming with Billing API)
            </Button>
          </Card>
        </div>
      )}
    </AppShell>
  );
}

export default function AdminPayoutsPage() {
  return (
    <ToastProvider>
      <AdminPayoutsInner />
    </ToastProvider>
  );
}
