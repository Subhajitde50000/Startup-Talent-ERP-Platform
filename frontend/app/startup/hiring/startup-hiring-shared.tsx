'use client';

import { ApiError } from '@/lib/api/client';

export const PIPELINE_STAGES = ['applied', 'review', 'shortlisted', 'interview', 'offered', 'hired'] as const;

export const REVIEWER_MOVE_STAGES = ['applied', 'review', 'shortlisted', 'interview', 'rejected'] as const;

export const STAGE_LABELS: Record<string, string> = {
  applied: 'Applied',
  review: 'In review',
  shortlisted: 'Shortlisted',
  interview: 'Interview',
  offered: 'Offer',
  hired: 'Hired',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

export const REJECTION_REASONS = [
  { value: 'skills_mismatch', label: 'Skills mismatch' },
  { value: 'experience', label: 'Experience level' },
  { value: 'role_filled', label: 'Role filled' },
  { value: 'compensation', label: 'Compensation' },
  { value: 'timing', label: 'Timing' },
  { value: 'other', label: 'Other' },
];

export const JOB_STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  open: 'Open',
  paused: 'Paused',
  closed: 'Closed',
  archived: 'Archived',
};

export const DEPARTMENT_OPTIONS = [
  { value: 'engineering', label: 'Engineering' },
  { value: 'product', label: 'Product' },
  { value: 'design', label: 'Design' },
  { value: 'sales', label: 'Sales' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'operations', label: 'Operations' },
  { value: 'finance', label: 'Finance' },
  { value: 'hr', label: 'HR' },
  { value: 'other', label: 'Other' },
];

export const EMPLOYMENT_TYPE_OPTIONS = [
  { value: 'full_time', label: 'Full-time' },
  { value: 'part_time', label: 'Part-time' },
  { value: 'contract', label: 'Contract' },
  { value: 'internship', label: 'Internship' },
];

export const WORK_MODE_OPTIONS = [
  { value: 'remote', label: 'Remote' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'onsite', label: 'On-site' },
];

export const VISIBILITY_OPTIONS = [
  { value: 'public', label: 'Public on Jobs marketplace' },
  { value: 'platform_only', label: 'Platform members only' },
  { value: 'link_only', label: 'Link only' },
];

export const INTERVIEW_FORMAT_OPTIONS = [
  { value: 'video', label: 'Video' },
  { value: 'phone', label: 'Phone' },
  { value: 'onsite', label: 'On-site' },
  { value: 'async', label: 'Async' },
];

export const RECOMMENDATION_OPTIONS = [
  { value: 'strong_yes', label: 'Strong yes' },
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
  { value: 'strong_no', label: 'Strong no' },
];

export function formatMoney(value: number | string | null | undefined, currency = 'INR'): string | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 0,
    }).format(n);
  } catch {
    return `${currency || 'INR'} ${value}`;
  }
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function labelFor(options: ReadonlyArray<{ value: string; label: string }>, value: string | null | undefined): string {
  return options.find((o) => o.value === value)?.label || value || '—';
}

export function errorMessage(err: unknown, fallback = 'Something went wrong.'): string {
  if (err instanceof ApiError) return err.message || fallback;
  if (err instanceof Error) return err.message || fallback;
  return fallback;
}

export function extractFieldErrors(err: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!(err instanceof ApiError) || !Array.isArray(err.details)) return out;
  for (const item of err.details) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { loc?: unknown; msg?: unknown };
    const loc = Array.isArray(record.loc) ? record.loc : [];
    const field = loc[loc.length - 1];
    if (typeof field === 'string' && record.msg && !out[field]) {
      out[field] = String(record.msg);
    }
  }
  return out;
}
