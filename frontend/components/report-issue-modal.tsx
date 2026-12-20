'use client';

import React, { useEffect, useId, useState } from 'react';
import { api, ApiError } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';
import { Button, Modal } from '@/components/ui/index';

export type ReportCategory = components['schemas']['ReportCategory'];

export type ReportOption = {
  value: ReportCategory;
  label: string;
};

export const DEFAULT_REPORT_OPTIONS: ReportOption[] = [
  { value: 'misleading', label: 'Misleading information or credentials' },
  { value: 'scam', label: 'Scam or fraud' },
  { value: 'impersonation', label: 'Impersonation' },
  { value: 'harassment', label: 'Harassment or abusive behavior' },
  { value: 'spam', label: 'Spam or unsolicited outreach' },
  { value: 'confidentiality_breach', label: 'Confidentiality / NDA breach' },
  { value: 'discrimination', label: 'Discrimination' },
  { value: 'no_show', label: 'No-show without notice' },
  { value: 'privacy', label: 'Privacy violation' },
  { value: 'inappropriate', label: 'Inappropriate conduct' },
  { value: 'other', label: 'Other' },
];

export type ReportTarget =
  | (
      | { targetId: string; targetHandle?: never }
      | { targetHandle: string; targetId?: never }
    ) & {
      mode: 'user_report';
      targetType: 'user' | 'organization' | 'job' | 'review' | 'post' | 'comment';
    }
  | {
      mode: 'support_ticket';
      subjectPrefix: string;
      contextLines?: string[];
      organizationId?: string | null;
    };

export type ReportSubmissionResult =
  | { kind: 'report'; id: string }
  | { kind: 'ticket'; ticketNumber: string };

interface ReportIssueModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  submitLabel?: string;
  options?: ReportOption[];
  categoryLabel?: string;
  detailsLabel?: string;
  detailsPlaceholder?: string;
  minLength?: number;
  maxLength?: number;
  target: ReportTarget;
  onSubmitted: (result: ReportSubmissionResult) => void;
}

export function ReportIssueModal({
  open,
  onOpenChange,
  title,
  description,
  submitLabel = 'Submit report',
  options = DEFAULT_REPORT_OPTIONS,
  categoryLabel = 'Reason',
  detailsLabel = 'Details & context',
  detailsPlaceholder = 'Share specific dates, context, and what happened…',
  minLength = 10,
  maxLength = 2000,
  target,
  onSubmitted,
}: ReportIssueModalProps) {
  const categoryId = useId();
  const detailsId = useId();
  const errorId = useId();

  const [category, setCategory] = useState<ReportCategory>(options[0]?.value ?? 'other');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setCategory(options[0]?.value ?? 'other');
      setDetails('');
      setError('');
      setSubmitting(false);
    }
    // Reset only when the modal opens, not when callers recreate options.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleClose = (nextOpen: boolean) => {
    if (submitting) return;
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleaned = details.trim();
    if (cleaned.length < minLength) {
      setError(`Please provide at least ${minLength} characters of detail.`);
      return;
    }
    if (cleaned.length > maxLength) {
      setError(`Please keep details under ${maxLength} characters.`);
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      if (target.mode === 'user_report') {
        const receipt = await api.userReports.create({
          target_type: target.targetType,
          ...(target.targetId ? { target_id: target.targetId } : { target_handle: target.targetHandle }),
          category,
          description: cleaned,
        });
        onOpenChange(false);
        onSubmitted({ kind: 'report', id: receipt.id });
        return;
      }

      const selectedLabel = options.find((o) => o.value === category)?.label || category;
      const subject = `${target.subjectPrefix}: ${selectedLabel}`.slice(0, 200);
      const bodyParts = [
        ...(target.contextLines || []),
        `Category: ${selectedLabel} (${category})`,
        '',
        cleaned,
      ];
      const ticket = await api.support.create({
        subject,
        body: bodyParts.join('\n').slice(0, 5000),
        ...(target.organizationId ? { organization_id: target.organizationId } : {}),
      });
      onOpenChange(false);
      onSubmitted({ kind: 'ticket', ticketNumber: ticket.ticket_number });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message || 'Could not submit your report. Please try again.');
      } else {
        setError('Could not submit your report. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onOpenChange={handleClose} title={title} description={description}>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label
            htmlFor={categoryId}
            style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--fm-muted)', marginBottom: 6 }}
          >
            {categoryLabel}
          </label>
          <select
            id={categoryId}
            value={category}
            onChange={(e) => setCategory(e.target.value as ReportCategory)}
            disabled={submitting}
            className="fm-input"
          >
            {options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={detailsId}
            style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--fm-muted)', marginBottom: 6 }}
          >
            {detailsLabel}
          </label>
          <textarea
            id={detailsId}
            rows={4}
            required
            minLength={minLength}
            maxLength={maxLength}
            value={details}
            onChange={(e) => {
              setDetails(e.target.value);
              if (error) setError('');
            }}
            disabled={submitting}
            placeholder={detailsPlaceholder}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            className="fm-input"
            style={{ minHeight: 100, paddingTop: 10, paddingBottom: 10 }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, fontSize: 11, color: 'var(--fm-muted)' }}>
            <span>Minimum {minLength} characters</span>
            <span>
              {details.length} / {maxLength}
            </span>
          </div>
        </div>

        {error && (
          <p
            id={errorId}
            role="alert"
            style={{ margin: 0, fontSize: 12, color: 'var(--fm-red, #B42318)', lineHeight: 1.45 }}
          >
            {error}
          </p>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="ghost" onClick={() => handleClose(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Submitting…' : submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
