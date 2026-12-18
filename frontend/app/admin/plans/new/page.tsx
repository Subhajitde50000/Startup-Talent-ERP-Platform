'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  Icon,
  PageHeader,
  ToastProvider,
  useToast,
} from '@/components/ui/index';

const DRAFT_STORAGE_KEY = 'admin_plan_draft_v1';

interface PlanDraftForm {
  id: string;
  name: string;
  role: string;
  type: string;
  monthlyPrice: string;
  annualPrice: string;
  status: string;
  entitlements: string[];
  newQuotaInput: string;
}

function createEmptyForm(): PlanDraftForm {
  return {
    id: `plan_${Date.now()}`,
    name: '',
    role: 'Startup Founder',
    type: 'Subscription',
    monthlyPrice: '₹4,999',
    annualPrice: '₹49,999',
    status: 'Draft',
    entitlements: ['Priority Support', 'AI Candidate Scorecards', 'Verified Badge'],
    newQuotaInput: '',
  };
}

function NewPlanInner() {
  const router = useRouter();
  const { toast } = useToast();
  const [form, setForm] = useState<PlanDraftForm>(() => createEmptyForm());
  const [lastAutoSaved, setLastAutoSaved] = useState<string | null>(null);
  const [hasDraftNotice, setHasDraftNotice] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.data && (parsed.data.name || parsed.data.monthlyPrice)) {
          setForm(parsed.data);
          setDraftSavedAt(parsed.savedAt || 'Earlier session');
          setHasDraftNotice(true);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleSaveDraft = useCallback(() => {
    const timestamp = new Date().toLocaleTimeString('en-IN', { hour12: false });
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ data: form, savedAt: timestamp }));
      setLastAutoSaved(timestamp);
      toast({ title: `Plan draft saved locally at ${timestamp}` });
    } catch {
      toast({ title: 'Failed to save draft to local storage', variant: 'warn' });
    }
  }, [form, toast]);

  useEffect(() => {
    if (!form.name && !form.monthlyPrice) return;
    const interval = setInterval(() => {
      try {
        const timestamp = new Date().toLocaleTimeString('en-IN', { hour12: false });
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ data: form, savedAt: timestamp }));
        setLastAutoSaved(timestamp);
      } catch {
        // silent fail on auto-save
      }
    }, 15000);
    return () => clearInterval(interval);
  }, [form]);

  const handleClearDraft = () => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      setForm(createEmptyForm());
      setHasDraftNotice(false);
      setLastAutoSaved(null);
      toast({ title: 'Draft discarded. Form reset.' });
    } catch {
      // ignore
    }
  };

  const handleAddQuota = () => {
    if (!form.newQuotaInput.trim()) return;
    setForm((prev) => ({
      ...prev,
      entitlements: [...prev.entitlements, prev.newQuotaInput.trim()],
      newQuotaInput: '',
    }));
  };

  const handleRemoveQuota = (index: number) => {
    setForm((prev) => ({
      ...prev,
      entitlements: prev.entitlements.filter((_, i) => i !== index),
    }));
  };

  const completionPercent = useMemo(() => {
    let score = 0;
    if (form.name.trim()) score += 35;
    if (form.monthlyPrice.trim()) score += 25;
    if (form.annualPrice.trim()) score += 20;
    if (form.entitlements.length > 0) score += 20;
    return score;
  }, [form]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast({ title: 'Please enter a Plan Display Title', variant: 'warn' });
      return;
    }

    setIsSubmitting(true);
    setTimeout(() => {
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // ignore
      }
      setIsSubmitting(false);
      toast({ title: `Plan "${form.name}" submitted to Maker-Checker approval queue` });
      setTimeout(() => {
        router.push('/admin/plans');
      }, 600);
    }, 500);
  };

  return (
    <AppShell role="admin">
      <PageHeader
        breadcrumbs={[
          { label: 'Admin', href: '/admin/dashboard' },
          { label: 'Plans & Entitlements', href: '/admin/plans' },
          { label: 'New Plan' },
        ]}
        title="Create New Plan Tier"
        subtitle="Define customer pricing, quota packages, platform roles, and billing rules."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {lastAutoSaved && (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--ink-3)]">
                <Icon name="runway" size={12} />
                Auto-saved at {lastAutoSaved}
              </span>
            )}
            <Link href="/admin/plans">
              <Button variant="ghost">
                <Icon name="chevronRight" size={14} className="rotate-180" />
                Back
              </Button>
            </Link>
            <Button variant="light" onClick={handleSaveDraft}>
              Save Draft
            </Button>
            <Button variant="primary" onClick={handleSubmit} disabled={isSubmitting}>
              <Icon name="done" size={14} />
              {isSubmitting ? 'Staging…' : 'Submit Plan (Maker-Checker)'}
            </Button>
          </div>
        }
      />

      {hasDraftNotice && (
        <Banner
          action={
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={() => setHasDraftNotice(false)}>
                Dismiss
              </Button>
              <Button variant="light" onClick={handleClearDraft}>
                <Icon name="delete" size={13} />
                Discard Draft
              </Button>
            </div>
          }
        >
          <span className="font-semibold text-[var(--ink)]">Draft restored</span>
          <span className="mx-1.5 text-[var(--ink-4)]">·</span>
          <span className="text-[var(--ink-2)]">
            Recovered from {draftSavedAt}. Your unsaved modifications are loaded.
          </span>
        </Banner>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <div className="mb-4 flex items-center gap-2">
              <Icon name="plans" size={16} className="text-[var(--ink-3)]" />
              <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                Plan parameters & pricing
              </h2>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4 text-[13px]">
              <div>
                <label htmlFor="new-plan-name" className="mb-1.5 block font-medium text-[var(--ink)]">
                  Plan Display Title
                </label>
                <input
                  id="new-plan-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Startup Seed Acceleration Tier"
                  required
                  className="h-10 w-full rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-[13px] text-[var(--ink)] focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="new-plan-monthly" className="mb-1.5 block font-medium text-[var(--ink)]">
                    Monthly Billing Price (INR)
                  </label>
                  <input
                    id="new-plan-monthly"
                    type="text"
                    value={form.monthlyPrice}
                    onChange={(e) => setForm({ ...form, monthlyPrice: e.target.value })}
                    placeholder="₹4,999"
                    required
                    className="h-10 w-full rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-[13px] text-[var(--ink)] focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="new-plan-annual" className="mb-1.5 block font-medium text-[var(--ink)]">
                    Annual Billing Price (INR)
                  </label>
                  <input
                    id="new-plan-annual"
                    type="text"
                    value={form.annualPrice}
                    onChange={(e) => setForm({ ...form, annualPrice: e.target.value })}
                    placeholder="₹49,999"
                    required
                    className="h-10 w-full rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-[13px] text-[var(--ink)] focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="new-plan-role" className="mb-1.5 block font-medium text-[var(--ink)]">
                    Target Platform Role
                  </label>
                  <select
                    id="new-plan-role"
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className="h-10 w-full rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-[13px] text-[var(--ink)] focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:outline-none"
                  >
                    <option value="Startup Founder">Startup Founder</option>
                    <option value="Employer">Employer</option>
                    <option value="Job Seeker">Job Seeker</option>
                    <option value="Investor">Investor</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="new-plan-type" className="mb-1.5 block font-medium text-[var(--ink)]">
                    Plan Type / Cadence
                  </label>
                  <select
                    id="new-plan-type"
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    className="h-10 w-full rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-[13px] text-[var(--ink)] focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:outline-none"
                  >
                    <option value="Subscription">Recurring Subscription</option>
                    <option value="One-Time Pass">One-Time Pass</option>
                    <option value="Add-On Quota Pack">Add-On Quota Pack</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-[var(--line-soft)] pt-4">
                <Button type="submit" variant="primary" disabled={isSubmitting}>
                  <Icon name="done" size={14} />
                  {isSubmitting ? 'Staging…' : 'Submit Plan (Maker-Checker)'}
                </Button>
                <Button type="button" variant="light" onClick={handleSaveDraft}>
                  Save Draft
                </Button>
                <Button type="button" variant="ghost" onClick={() => router.push('/admin/plans')}>
                  Cancel
                </Button>
              </div>
            </form>
          </Card>

          <Card>
            <div className="mb-3 flex items-center gap-2">
              <Icon name="deliverables" size={16} className="text-[var(--ink-3)]" />
              <h2 className="font-heading text-[16px] font-semibold text-[var(--ink)]">
                Included quotas & entitlements
              </h2>
            </div>
            <div className="space-y-3 text-[13px]">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.newQuotaInput}
                  onChange={(e) => setForm({ ...form, newQuotaInput: e.target.value })}
                  placeholder="e.g. 15 Active Job Posts, Unlimited Mock Interviews…"
                  aria-label="New quota entitlement"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddQuota();
                    }
                  }}
                  className="h-9 flex-1 rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3 text-[13px] text-[var(--ink)] focus:border-[var(--ink)] focus:bg-[var(--surface)] focus:outline-none"
                />
                <Button type="button" variant="light" onClick={handleAddQuota}>
                  <Icon name="add" size={14} />
                  Add Quota
                </Button>
              </div>

              <div className="space-y-2">
                {form.entitlements.map((ent, idx) => (
                  <div
                    key={`${ent}-${idx}`}
                    className="flex items-center justify-between rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <Icon name="done" size={14} className="shrink-0 text-[var(--ink)]" />
                      <span className="font-medium text-[var(--ink)]">{ent}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveQuota(idx)}
                      aria-label={`Remove ${ent}`}
                      className="rounded-[var(--r-xs)] p-1 text-[var(--ink-3)] hover:text-[var(--ink)]"
                    >
                      <Icon name="delete" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 font-heading text-[16px] font-semibold text-[var(--ink)]">
              Catalog card live preview
            </h2>
            <div className="rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--surface-soft)] p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <Badge variant="neutral">{form.role}</Badge>
                <Badge variant="warn">{form.status}</Badge>
              </div>
              <h3 className="font-heading text-[17px] font-semibold text-[var(--ink)]">
                {form.name || 'Untitled Plan Tier'}
              </h3>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[20px] font-semibold text-[var(--ink)]">
                  {form.monthlyPrice || '₹0'}
                </span>
                <span className="text-[12px] text-[var(--ink-3)]">/ month</span>
                <span className="text-[12px] text-[var(--ink-4)]">
                  ({form.annualPrice || '₹0'}/yr)
                </span>
              </div>
              <div className="mt-3 space-y-1.5 border-t border-[var(--line-soft)] pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-3)]">
                  Included Quotas
                </p>
                {form.entitlements.map((ent, i) => (
                  <div key={`${ent}-${i}`} className="flex items-start gap-2 text-[12px] text-[var(--ink-2)]">
                    <Icon name="done" size={13} className="mt-0.5 shrink-0 text-[var(--ink)]" />
                    <span>{ent}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-2 border-t border-[var(--line-soft)] pt-3 text-[12px]">
              <div className="flex justify-between">
                <span className="text-[var(--ink-3)]">Configuration completeness</span>
                <span className="font-semibold text-[var(--ink)]">{completionPercent}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-soft)]">
                <div
                  className="h-full bg-[var(--ink)] transition-all duration-300"
                  style={{ width: `${completionPercent}%` }}
                />
              </div>
            </div>
          </Card>

          <Card variant="warn">
            <div className="flex items-start gap-2.5 text-[12px]">
              <Icon name="warning" size={16} className="mt-0.5 shrink-0 text-[var(--ink)]" />
              <div>
                <p className="font-semibold text-[var(--ink)]">Maker-Checker safeguard</p>
                <p className="mt-1 leading-relaxed text-[var(--ink-2)]">
                  Submitting this plan places it in the pending audit queue. A secondary Finance Controller must approve before public subscriber checkout activates.
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

export default function NewPlanPage() {
  return (
    <ToastProvider>
      <NewPlanInner />
    </ToastProvider>
  );
}
