'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  Icon,
  PageHeader,
  StatCard,
  ToastProvider,
  useToast,
} from '@/components/ui/index';

import { downloadCsv, slugifyFilename, todayStamp } from '@/lib/export-utils';

interface BatchSummary {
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

interface BatchLine {
  id: string;
  mentor: string;
  bank: string;
  gross: string;
  tds: string;
  net: string;
  sessions: number;
}

const BATCH_SUMMARIES: BatchSummary[] = [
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

const SAMPLE_LINES: BatchLine[] = [
  { id: 'ln_1', mentor: 'Vikram Singh', bank: 'HDFC ****4910', gross: '₹24,000', tds: '₹2,400', net: '₹21,600', sessions: 6 },
  { id: 'ln_2', mentor: 'Ananya Deshmukh', bank: 'ICICI ****1102', gross: '₹18,000', tds: '₹1,800', net: '₹16,200', sessions: 4 },
  { id: 'ln_3', mentor: 'Siddharth Rao', bank: 'SBI ****8831', gross: '₹15,000', tds: '₹1,500', net: '₹13,500', sessions: 3 },
  { id: 'ln_4', mentor: 'Meera Krishnan', bank: 'Axis ****2219', gross: '₹12,000', tds: '₹1,200', net: '₹10,800', sessions: 3 },
];

function PayoutBatchDetailInner() {
  const params = useParams<{ id?: string }>();
  const { toast } = useToast();
  const batchId = params?.id || 'bat_2026_11_w1';
  const batch = BATCH_SUMMARIES.find((b) => b.id === batchId) || BATCH_SUMMARIES[0];
  const [status, setStatus] = useState(batch.status);

  const handleApproveBatch = () => {
    setStatus('Disbursed (NEFT)');
    toast({ title: `Batch ${batch.id} verified and released to NEFT settlement gateway` });
  };

  return (
    <AppShell role="admin">
      <PageHeader
        breadcrumbs={[
          { label: 'Admin', href: '/admin/dashboard' },
          { label: 'Payouts & Escrow', href: '/admin/payouts' },
          { label: batch.id },
        ]}
        title={`Settlement Batch: ${batch.cycle}`}
        subtitle={`Created by ${batch.createdBy} · ${batch.createdAt}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/payouts">
              <Button variant="ghost">
                <Icon name="chevronRight" size={14} className="rotate-180" />
                Back to Payouts
              </Button>
            </Link>
            <Button
              variant="light"
              onClick={() => {
                downloadCsv(
                  `payout-batch-${slugifyFilename(batch.id, 'batch')}-${todayStamp()}.csv`,
                  ['Batch ID', 'Cycle', 'Line ID', 'Mentor', 'Bank Account', 'Sessions', 'Gross', 'TDS', 'Net Payable', 'Status'],
                  SAMPLE_LINES.map((ln) => [
                    batch.id,
                    batch.cycle,
                    ln.id,
                    ln.mentor,
                    ln.bank,
                    ln.sessions,
                    ln.gross,
                    ln.tds,
                    ln.net,
                    status,
                  ]),
                );
                toast({ title: `Exported bank settlement file for ${batch.id}.` });
              }}
            >
              <Icon name="download" size={14} />
              Bank File
            </Button>
            {status.includes('Awaiting') && (
              <Button variant="primary" onClick={handleApproveBatch}>
                <Icon name="done" size={14} />
                Approve & Release NEFT
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Beneficiaries" value={`${batch.beneficiaries} mentors`} icon="team" />
        <StatCard label="Gross Settlement" value={batch.grossAmount} icon="revenue" />
        <StatCard label="Platform Commission" value={batch.commission} icon="billing" />
        <StatCard label="Net Disbursable" value={batch.netPayable} hint={status} icon="commitments" />
      </div>

      {status.includes('Awaiting') && (
        <Banner
          action={
            <Button variant="primary" onClick={handleApproveBatch}>
              Verify & Release
            </Button>
          }
        >
          <span className="font-semibold text-[var(--ink)]">Maker-Checker verification pending</span>
          <span className="mx-1.5 text-[var(--ink-4)]">·</span>
          <span className="text-[var(--ink-2)]">
            Created by {batch.createdBy}. Releasing this batch initiates immutable NEFT transfers.
          </span>
        </Banner>
      )}

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
              Beneficiary disbursement lines
            </h2>
            <p className="text-[12px] text-[var(--ink-3)]">
              Per-mentor gross earnings, 10% TDS deduction, and net NEFT payout.
            </p>
          </div>
          <Badge variant={status.includes('Awaiting') ? 'warn' : 'soft'}>{status}</Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-[var(--line)] text-[11px] uppercase tracking-[0.06em] text-[var(--ink-3)]">
              <tr>
                <th className="py-2 pr-3 font-medium">Mentor</th>
                <th className="px-3 py-2 font-medium">Bank Account</th>
                <th className="px-3 py-2 font-medium">Sessions</th>
                <th className="px-3 py-2 font-medium">Gross</th>
                <th className="px-3 py-2 font-medium">TDS (10%)</th>
                <th className="py-2 pl-3 font-medium">Net Payout</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line-soft)]">
              {SAMPLE_LINES.map((ln) => (
                <tr key={ln.id} className="hover:bg-[var(--surface-soft)]">
                  <td className="py-2.5 pr-3 font-medium text-[var(--ink)]">{ln.mentor}</td>
                  <td className="px-3 py-2.5 font-mono text-[12px] text-[var(--ink-2)]">{ln.bank}</td>
                  <td className="px-3 py-2.5 text-[var(--ink-2)]">{ln.sessions}</td>
                  <td className="px-3 py-2.5 text-[var(--ink-2)]">{ln.gross}</td>
                  <td className="px-3 py-2.5 text-[var(--ink-3)]">{ln.tds}</td>
                  <td className="py-2.5 pl-3 font-semibold text-[var(--ink)]">{ln.net}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </AppShell>
  );
}

export default function PayoutBatchDetailPage() {
  return (
    <ToastProvider>
      <PayoutBatchDetailInner />
    </ToastProvider>
  );
}
