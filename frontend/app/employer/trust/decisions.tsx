'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Icon, Modal } from '@/components/ui/index';
import { EmptyBlock, ErrorBlock, FieldError, LoadingBlock, fieldErrorsFrom } from '@/components/async-state';
import { api } from '@/lib/api/client';
import { fmtDay } from './verification';

const APPEAL_MIN = 20;
const APPEAL_MAX = 4000;
const MANAGER_ROLES = new Set(['owner', 'admin']);

const ACTION_TEXT: Record<string, string> = {
  warned: 'Warning issued',
  removed: 'Listing removed',
  suspended: 'Organization suspended',
  dismissed: 'Report dismissed',
};
const SUBJECT_TEXT: Record<string, string> = { job: 'Job', organization: 'Organization', user: 'Account', review: 'Review' };
const CATEGORY_TEXT: Record<string, string> = {
  spam: 'Spam',
  scam: 'Scam',
  impersonation: 'Impersonation',
  harassment: 'Harassment',
  inappropriate: 'Inappropriate content',
  misleading: 'Misleading information',
  discrimination: 'Discrimination',
  no_show: 'No-show',
  confidentiality_breach: 'Confidentiality breach',
  privacy: 'Privacy',
  other: 'Other',
};

export function appealStatusText(appeal: any): string | null {
  if (!appeal) return null;
  if (appeal.status === 'resolved') return appeal.outcome === 'overturned' ? 'Appeal accepted, decision reversed' : 'Appeal rejected, decision stands';
  return appeal.status === 'in_review' ? 'Appeal in review' : 'Appeal submitted';
}

export function useModerationDecisions(org: any) {
  const allowed = Boolean(org && MANAGER_ROLES.has(org.my_role));
  const [state, setState] = useState<{ loading: boolean; error: string; page: any }>({ loading: false, error: '', page: null });
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  const orgId = org?.id || null;

  useEffect(() => {
    if (!orgId || !allowed) {
      setState({ loading: false, error: '', page: null });
      return undefined;
    }
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: '' }));
    api.moderationDecisions
      .list({ organization_id: orgId, limit: 50 }, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) setState({ loading: false, error: '', page });
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setState({ loading: false, error: err?.message || 'Could not load moderation decisions.', page: null });
        }
      });
    return () => controller.abort();
  }, [orgId, allowed, reloadKey]);

  return { ...state, allowed, items: state.page?.items || [], activeDisputes: state.page?.active_disputes ?? null, reload };
}

export function DecisionsList({ org, orgLoading, decisions, onAppeal }: { org: any; orgLoading: boolean; decisions: any; onAppeal: (d: any) => void }) {
  const TypedLoading = LoadingBlock as any;
  const TypedEmpty = EmptyBlock as any;
  const TypedError = ErrorBlock as any;

  if (orgLoading || (decisions.loading && !decisions.page)) return <TypedLoading label="Loading moderation decisions" rows={2} />;
  if (!org) {
    return <TypedEmpty title="No organization yet" hint="Moderation decisions appear here once you run an active employer or startup organization." />;
  }
  if (!decisions.allowed) {
    return <TypedEmpty title="Only owners and admins can see moderation decisions" hint={`Ask an owner or admin of ${org.name} for details.`} />;
  }
  if (decisions.error) return <TypedError title="Could not load moderation decisions" message={decisions.error} onRetry={decisions.reload} />;
  if (decisions.items.length === 0) {
    return <TypedEmpty title="No moderation decisions" hint={`Nothing about ${org.name} or its listings has been actioned by the trust team.`} />;
  }
  const now = Date.now();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {decisions.items.map((d: any) => {
        const windowOpen = d.appealable && new Date(d.appeal_deadline).getTime() > now;
        const status = appealStatusText(d.appeal);
        return (
          <div
            key={d.case_id}
            style={{
              borderRadius: 'var(--fm-r-sm)',
              border: '1px solid var(--fm-border)',
              background: 'var(--fm-bg)',
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="warning" size={16} />
                <span style={{ fontWeight: 600, color: 'var(--fm-ink)', fontSize: 13 }}>
                  {ACTION_TEXT[d.action] || d.action}: {SUBJECT_TEXT[d.subject.type] || d.subject.type} {d.subject.label ? `“${d.subject.label}”` : ''}
                </span>
              </div>
              <span className="fm-muted" style={{ fontSize: 12, fontWeight: 500 }}>Decided {fmtDay(d.resolved_at)}</span>
            </div>
            {d.categories.length > 0 && (
              <p className="fm-muted" style={{ margin: 0, fontSize: 12 }}>
                Reported for: {d.categories.map((c: string) => CATEGORY_TEXT[c] || c).join(', ')}
              </p>
            )}
            {d.appeal ? (
              <div style={{ borderRadius: 'var(--fm-r-sm)', border: '1px solid var(--fm-border)', background: 'var(--fm-surface)', padding: 12, fontSize: 12 }}>
                <p style={{ margin: 0, fontWeight: 600, color: d.appeal.outcome === 'overturned' ? 'var(--fm-green)' : 'var(--fm-amber-ink)' }}>
                  {status}
                  {d.appeal.decided_at ? ` on ${fmtDay(d.appeal.decided_at)}` : ` (filed ${fmtDay(d.appeal.created_at)})`}
                </p>
                {d.appeal.decision_note && (
                  <p className="fm-muted" style={{ margin: '6px 0 0', whiteSpace: 'pre-line' }}>
                    {d.appeal.decision_note}
                  </p>
                )}
              </div>
            ) : windowOpen ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                <Button variant="sm" onClick={() => onAppeal(d)}>
                  File Clarification / Appeal
                </Button>
                <span className="fm-muted" style={{ fontSize: 12 }}>You can appeal until {fmtDay(d.appeal_deadline)}.</span>
              </div>
            ) : (
              <p className="fm-muted" style={{ margin: 0, fontSize: 12 }}>
                {d.appealable ? `The appeal window closed on ${fmtDay(d.appeal_deadline)}.` : 'This decision cannot be appealed.'}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function AppealModal({ decision, onClose, onSubmitted }: { decision: any; onClose: () => void; onSubmitted: (appeal: any) => void }) {
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const length = reason.trim().length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormError('');
    if (length < APPEAL_MIN) {
      setErrors({ reason: `Please explain in at least ${APPEAL_MIN} characters.` });
      return;
    }
    setSaving(true);
    try {
      const appeal = await api.appeals.create({ case_id: decision.case_id, reason: reason.trim() });
      onSubmitted(appeal);
    } catch (err: any) {
      const found = fieldErrorsFrom(err) as Record<string, string>;
      setErrors(found);
      setFormError(found.reason ? '' : err?.message || 'The appeal could not be sent.');
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
      title="Submit Compliance Appeal"
      description={`${ACTION_TEXT[decision.action] || decision.action}: ${decision.subject.label || SUBJECT_TEXT[decision.subject.type]}. Explain why the decision was wrong; a different trust team member reviews it. Each decision can be appealed once.`}
    >
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label htmlFor="appeal-text" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--fm-ink)', marginBottom: 6 }}>
            Appeal Explanation &amp; Context
          </label>
          <textarea
            id="appeal-text"
            rows={4}
            required
            maxLength={APPEAL_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Explain what was misunderstood and what has changed since…"
            aria-invalid={Boolean(errors.reason)}
            aria-describedby="appeal-text-count"
            style={{
              width: '100%',
              borderRadius: 'var(--fm-r-sm)',
              border: '1px solid var(--fm-border)',
              background: 'var(--fm-surface)',
              padding: 10,
              fontSize: 13,
              color: 'var(--fm-ink)',
            }}
          />
          <span id="appeal-text-count" className="fm-muted" style={{ fontSize: 11 }}>
            {length} / {APPEAL_MAX} characters (at least {APPEAL_MIN})
          </span>
          <FieldError>{errors.reason}</FieldError>
        </div>
        {formError && (
          <p role="alert" style={{ margin: 0, fontSize: 12, color: 'var(--fm-amber-ink)' }}>
            {formError}
          </p>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Submitting…' : 'Submit Appeal'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
