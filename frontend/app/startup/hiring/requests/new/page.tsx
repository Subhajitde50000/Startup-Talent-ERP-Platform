'use client';

import { Suspense, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, type OrganizationRead } from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import {
  AppShell,
  Button,
  Card,
  EmptyState,
  PageHeader,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import {
  DEPARTMENT_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  WORK_MODE_OPTIONS,
  errorMessage,
  extractFieldErrors,
  formatMoney,
} from '../../startup-hiring-shared';
import { HiringRequestNewSkeleton } from './loading';

const STAGE_ORDER = ['idea', 'prototype', 'early_revenue', 'growth', 'mature'];
const STAGE_LABELS: Record<string, string> = {
  idea: 'Idea',
  prototype: 'Prototype',
  early_revenue: 'Early Revenue',
  growth: 'Growth',
  mature: 'Mature',
};

const EMPTY_REQUEST = {
  role_title: '',
  department: 'engineering',
  headcount: '1',
  why_now: 'stage_plan',
  urgency: 'normal',
  employment_type: 'full_time',
  work_mode: 'hybrid',
  monthly_budget: '',
  target_start: '',
  skills: '',
  stage_criterion_id: '',
  justification: '',
};

type RequestForm = typeof EMPTY_REQUEST;

const inputStyle: CSSProperties = {
  marginTop: 6,
  width: '100%',
  minHeight: 40,
  padding: '0 12px',
  borderRadius: 'var(--fm-r-sm)',
  border: '1px solid var(--fm-border)',
  background: 'var(--fm-surface)',
  color: 'var(--fm-ink)',
  fontSize: 13,
};

const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: 13,
  fontWeight: 600,
  color: 'var(--fm-ink)',
};

function NewHiringRequestContent() {
  const router = useRouter();
  const { user } = useAuth() as { user: { display_name?: string | null; avatar_url?: string | null } | null };
  const { toast } = useToast();

  const [orgPhase, setOrgPhase] = useState<'loading' | 'ready' | 'no-org' | 'error'>('loading');
  const [orgError, setOrgError] = useState('');
  const [org, setOrg] = useState<OrganizationRead | null>(null);
  const [reloadOrg, setReloadOrg] = useState(0);

  const [form, setForm] = useState<RequestForm>(EMPTY_REQUEST);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState<'' | 'draft' | 'submit'>('');
  const [criteria, setCriteria] = useState<{ state: 'loading' | 'ready' | 'error'; options: { id: string; label: string }[] }>({
    state: 'loading',
    options: [],
  });
  const [runway, setRunway] = useState<{ burn: number; months: number } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setOrgPhase('loading');
    setOrgError('');
    api.organizations
      .mine(controller.signal)
      .then((orgs) => {
        if (controller.signal.aborted) return;
        const startup = orgs.find((o) => o.type === 'startup') || null;
        if (!startup) {
          setOrg(null);
          setOrgPhase('no-org');
          return;
        }
        setOrg(startup);
        setOrgPhase('ready');
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setOrgError(errorMessage(err, 'Could not load your startup workspace.'));
        setOrgPhase('error');
      });
    return () => controller.abort();
  }, [reloadOrg]);

  const canWrite = Boolean(org?.my_role && ['owner', 'admin', 'member'].includes(org.my_role));

  useEffect(() => {
    if (!org || !canWrite) return undefined;
    const controller = new AbortController();
    const { signal } = controller;

    api.stage
      .summary(org.id, signal)
      .then(async (summary) => {
        if (!summary.stage) {
          setCriteria({ state: 'ready', options: [] });
          return;
        }
        const idx = STAGE_ORDER.indexOf(summary.stage);
        const stages = [summary.stage, STAGE_ORDER[idx + 1]].filter((s): s is string => Boolean(s));
        const boards = await Promise.all(stages.map((s) => api.stage.criteria(org.id, s as any, signal)));
        if (signal.aborted) return;
        const options = boards.flatMap((board) =>
          (board.items || [])
            .filter((c) => c.is_exit_criterion)
            .map((c) => ({ id: c.criterion_id, label: `${STAGE_LABELS[board.stage] || board.stage}: ${c.title}` }))
        );
        setCriteria({ state: 'ready', options });
      })
      .catch(() => {
        if (!signal.aborted) setCriteria({ state: 'error', options: [] });
      });

    api.metrics
      .latest(org.id, signal)
      .then((latest) => {
        if (signal.aborted) return;
        const value = (key: string) => {
          const row = (latest.items || []).find((m) => m.metric_key === key);
          const n = row ? Number(row.value) : NaN;
          return Number.isFinite(n) ? n : null;
        };
        const burn = value('burn');
        const months = value('runway_months');
        setRunway(burn && burn > 0 && months != null ? { burn, months } : null);
      })
      .catch(() => {
        if (!signal.aborted) setRunway(null);
      });

    return () => controller.abort();
  }, [org, canWrite]);

  const setField =
    (key: keyof RequestForm) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const value = e.target.value;
      setForm((f) => ({ ...f, [key]: value }));
      setErrors((prev) => ({ ...prev, [key === 'monthly_budget' ? 'budget_amount' : key]: '' }));
    };

  const headcount = Math.max(1, Number(form.headcount) || 1);
  const monthly = form.monthly_budget.trim() === '' ? null : Number(form.monthly_budget);
  const monthlyCost = monthly != null && Number.isFinite(monthly) && monthly >= 0 ? monthly * headcount : null;
  const runwayAfter =
    runway && monthlyCost != null ? (runway.months * runway.burn) / (runway.burn + monthlyCost) : null;

  const submit = async (submitForApproval: boolean) => {
    if (!org) return;
    setErrors({});
    setFormError('');
    if (!form.role_title.trim()) {
      setErrors({ role_title: 'Role title is required.' });
      return;
    }
    if (monthly != null && (!Number.isFinite(monthly) || monthly < 0)) {
      setErrors({ budget_amount: 'Enter the monthly budget as a number, e.g. 120000.' });
      return;
    }
    setBusy(submitForApproval ? 'submit' : 'draft');
    try {
      await api.hiringRequests.create(org.id, {
        role_title: form.role_title.trim(),
        department: form.department as any,
        headcount,
        why_now: form.why_now as any,
        urgency: form.urgency as any,
        employment_type: form.employment_type as any,
        work_mode: form.work_mode as any,
        budget_amount: monthly == null ? null : (Math.round(monthly * 12 * 100) / 100).toFixed(2),
        currency: 'INR',
        target_start: form.target_start || null,
        skills: form.skills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        stage_criterion_id: form.stage_criterion_id || null,
        justification: form.justification.trim() || null,
        submit: submitForApproval,
      });
      toast({ title: submitForApproval ? 'Hiring request submitted for approval.' : 'Request saved as draft.' });
      setTimeout(() => router.push('/startup/hiring'), 700);
    } catch (e) {
      const fields = extractFieldErrors(e);
      setErrors(fields);
      if (!Object.keys(fields).length) setFormError(errorMessage(e, 'Could not save the request.'));
    } finally {
      setBusy('');
    }
  };

  return (
    <AppShell
      role="startup"
      userName={user?.display_name || undefined}
      userAvatarUrl={user?.avatar_url || undefined}
    >
      {orgPhase === 'loading' ? (
        <HiringRequestNewSkeleton />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
          <PageHeader
            breadcrumbs={[
              { label: 'Startup', href: '/startup/dashboard' },
              { label: 'Hiring', href: '/startup/hiring' },
              { label: 'New request' },
            ]}
            title="New hiring request"
            subtitle="Capture the hiring need before drafting a job post."
            actions={
              <Link href="/startup/hiring" className="fm-btn fm-btn--ghost">
                Cancel
              </Link>
            }
          />

          {orgPhase === 'error' ? (
            <EmptyState
              icon="warning"
              title="Could not load your startup workspace"
              description={orgError}
              actionLabel="Retry"
              onAction={() => setReloadOrg((n) => n + 1)}
            />
          ) : orgPhase === 'no-org' || !org ? (
            <EmptyState
              icon="startupProfile"
              title="No startup workspace yet"
              description="Create or join a startup workspace to submit hiring requests."
              actionLabel="Go to startup profile"
              actionHref="/startup/profile"
            />
          ) : !canWrite ? (
            <EmptyState
              icon="trust"
              title="Access restricted for your role"
              description="Viewers cannot create hiring requests. Ask an owner or admin for member access."
              actionLabel="Back to hiring"
              actionHref="/startup/hiring"
            />
          ) : (
            <div className="fm-grid-sidebar" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(260px, 1fr)', gap: 'var(--fm-gap)', alignItems: 'start' }}>
              <form
                noValidate
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  submit(true);
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}
              >
                <Card variant="lg">
                  <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--fm-ink)' }}>Role details</h2>
                  <label style={labelStyle}>
                    Role title
                    <input
                      required
                      value={form.role_title}
                      onChange={setField('role_title')}
                      placeholder="e.g. Backend Engineer"
                      aria-invalid={Boolean(errors.role_title)}
                      style={inputStyle}
                    />
                    {errors.role_title && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.role_title}</p>}
                  </label>

                  <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                    <label style={labelStyle}>
                      Department
                      <select value={form.department} onChange={setField('department')} style={inputStyle}>
                        {DEPARTMENT_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                      {errors.department && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.department}</p>}
                    </label>
                    <label style={labelStyle}>
                      Headcount
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={form.headcount}
                        onChange={setField('headcount')}
                        aria-invalid={Boolean(errors.headcount)}
                        style={inputStyle}
                      />
                      {errors.headcount && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.headcount}</p>}
                    </label>
                    <label style={labelStyle}>
                      Why now?
                      <select value={form.why_now} onChange={setField('why_now')} style={inputStyle}>
                        <option value="stage_plan">Stage plan</option>
                        <option value="growth">Growth</option>
                        <option value="replacement">Replacement</option>
                        <option value="skill_gap">Skill gap</option>
                      </select>
                      {errors.why_now && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.why_now}</p>}
                    </label>
                    <label style={labelStyle}>
                      Urgency
                      <select value={form.urgency} onChange={setField('urgency')} style={inputStyle}>
                        <option value="normal">Medium</option>
                        <option value="high">High</option>
                        <option value="low">Low</option>
                      </select>
                      {errors.urgency && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.urgency}</p>}
                    </label>
                    <label style={labelStyle}>
                      Employment type
                      <select value={form.employment_type} onChange={setField('employment_type')} style={inputStyle}>
                        {EMPLOYMENT_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                      {errors.employment_type && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.employment_type}</p>}
                    </label>
                    <label style={labelStyle}>
                      Work mode
                      <select value={form.work_mode} onChange={setField('work_mode')} style={inputStyle}>
                        {WORK_MODE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                      {errors.work_mode && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.work_mode}</p>}
                    </label>
                  </div>
                </Card>

                <Card variant="lg">
                  <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--fm-ink)' }}>Plan and budget</h2>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                    <label style={labelStyle}>
                      Budget per hire (monthly, ₹)
                      <input
                        inputMode="decimal"
                        value={form.monthly_budget}
                        onChange={setField('monthly_budget')}
                        placeholder="e.g. 120000"
                        aria-invalid={Boolean(errors.budget_amount)}
                        style={inputStyle}
                      />
                      {errors.budget_amount && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.budget_amount}</p>}
                    </label>
                    <label style={labelStyle}>
                      Target start date
                      <input
                        type="date"
                        value={form.target_start}
                        onChange={setField('target_start')}
                        aria-invalid={Boolean(errors.target_start)}
                        style={inputStyle}
                      />
                      {errors.target_start && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.target_start}</p>}
                    </label>
                  </div>

                  <label style={{ ...labelStyle, marginTop: 14 }}>
                    Skills and must-haves
                    <input
                      value={form.skills}
                      onChange={setField('skills')}
                      placeholder="Add relevant skills, separated by commas"
                      aria-invalid={Boolean(errors.skills)}
                      style={inputStyle}
                    />
                    {errors.skills && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.skills}</p>}
                  </label>

                  <label style={{ ...labelStyle, marginTop: 14 }}>
                    Link to stage criterion
                    <select
                      value={form.stage_criterion_id}
                      onChange={setField('stage_criterion_id')}
                      disabled={criteria.state === 'loading'}
                      aria-invalid={Boolean(errors.stage_criterion_id)}
                      style={inputStyle}
                    >
                      <option value="">
                        {criteria.state === 'loading'
                          ? 'Loading stage criteria…'
                          : criteria.state === 'error'
                            ? 'Stage criteria unavailable'
                            : criteria.options.length
                              ? 'Not linked'
                              : 'No stage exit criteria set up'}
                      </option>
                      {criteria.options.map((c) => (
                        <option key={c.id} value={c.id}>{c.label}</option>
                      ))}
                    </select>
                    {errors.stage_criterion_id && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.stage_criterion_id}</p>}
                  </label>

                  <label style={{ ...labelStyle, marginTop: 14 }}>
                    Why this role now?
                    <textarea
                      rows={3}
                      value={form.justification}
                      onChange={setField('justification')}
                      placeholder="How will this hire move the startup forward?"
                      aria-invalid={Boolean(errors.justification)}
                      style={{ ...inputStyle, minHeight: 88, padding: '10px 12px', resize: 'vertical' }}
                    />
                    {errors.justification && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-amber-ink)' }}>{errors.justification}</p>}
                  </label>
                </Card>

                {formError && (
                  <div
                    role="alert"
                    style={{
                      borderRadius: 'var(--fm-r-sm)',
                      border: '1px solid var(--fm-amber-border)',
                      background: 'var(--fm-amber-soft)',
                      padding: '10px 14px',
                      fontSize: 12,
                      color: 'var(--fm-amber-ink)',
                    }}
                  >
                    {formError}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <Button variant="light" disabled={Boolean(busy)} onClick={() => submit(false)}>
                    {busy === 'draft' ? 'Saving…' : 'Save draft'}
                  </Button>
                  <Button type="submit" variant="primary" disabled={Boolean(busy)}>
                    {busy === 'submit' ? 'Submitting…' : 'Submit request'}
                  </Button>
                </div>
              </form>

              <Card>
                <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700, color: 'var(--fm-ink)' }}>What this affects</h2>
                <div style={{ borderRadius: 'var(--fm-r-sm)', background: 'var(--fm-bg)', padding: 14 }}>
                  <p className="fm-muted" style={{ margin: 0, fontSize: 12 }}>Estimated monthly cost</p>
                  <div style={{ marginTop: 4, fontSize: 22, fontWeight: 700, color: 'var(--fm-ink)' }}>
                    {monthlyCost != null ? `${formatMoney(monthlyCost)} / mo` : 'Enter a budget'}
                  </div>
                  {monthlyCost != null && headcount > 1 && (
                    <p className="fm-muted" style={{ margin: '4px 0 0', fontSize: 11 }}>
                      {headcount} × {formatMoney(monthly)}
                    </p>
                  )}
                  {runway && runwayAfter != null && (
                    <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--fm-ink)' }}>
                      Estimated runway:{' '}
                      <strong>
                        {runway.months.toFixed(1).replace(/\.0$/, '')} → {runwayAfter.toFixed(1)} months
                      </strong>
                    </p>
                  )}
                </div>
                <p className="fm-muted" style={{ margin: '12px 0 0', fontSize: 12, lineHeight: 1.5 }}>
                  {runway
                    ? 'Illustrative estimate based on your latest burn and runway metrics. Confirm budget with an Owner before publishing.'
                    : 'Add burn and runway metrics to see the runway impact. Confirm budget with an Owner before publishing.'}
                </p>
              </Card>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}

export default function NewHiringRequestPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<AppShell role="startup"><HiringRequestNewSkeleton /></AppShell>}>
        <NewHiringRequestContent />
      </Suspense>
    </ToastProvider>
  );
}
