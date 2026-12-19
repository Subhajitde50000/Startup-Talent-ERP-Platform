'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button, Icon, Modal } from '@/components/ui/index';
import { ErrorBlock, FieldError, LoadingBlock } from '@/components/async-state';
import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import { checkLabel, typeLabel } from '@/app/admin/verifications/format';
import type { IconName } from '@/lib/icons';

const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp'];
const ACCEPT = '.pdf,.docx,.txt,.png,.jpg,.jpeg,.webp';

export const fmtDay = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }) : '—';
export const fmtMonth = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short', year: 'numeric' }) : '—';

const VERIFIABLE_ORG_TYPES = new Set(['employer', 'startup', 'agency']);

export function useEmployerVerification(selectedOrgId: string | null) {
  const { user, loading: authLoading } = useAuth() as { user: any; loading: boolean };
  const [state, setState] = useState<{ loading: boolean; error: string; orgs: any[]; org?: any; page: any }>({
    loading: true,
    error: '',
    orgs: [],
    page: null,
  });
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (authLoading || !user) return undefined;
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: '' }));
    (async () => {
      const all = await api.organizations.mine(controller.signal);
      const orgs = all.filter((o) => VERIFIABLE_ORG_TYPES.has(o.type) && o.status === 'active');
      const org =
        orgs.find((o) => o.id === selectedOrgId) ||
        orgs.find((o) => o.type === 'employer') ||
        orgs[0] ||
        null;
      const page = org ? await api.verifications.listOrganization(org.id, { limit: 50 }, controller.signal) : null;
      return { orgs, org, page };
    })()
      .then(({ orgs, org, page }) => {
        if (!controller.signal.aborted) setState({ loading: false, error: '', orgs, org, page });
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setState({ loading: false, error: err?.message || 'Could not load your verification status.', orgs: [], page: null });
        }
      });
    return () => controller.abort();
  }, [authLoading, user, selectedOrgId, reloadKey]);

  const items: any[] = state.page?.items || [];
  const now = Date.now();
  const company = items.filter((v) => v.verification_type === 'company');
  const currentCompany = company.find(
    (v) => v.status === 'verified' && v.expires_at && new Date(v.expires_at).getTime() > now,
  );
  const pendingCompany = company.find((v) => v.status === 'pending');
  return {
    ...state,
    org: state.org || null,
    items,
    options: (state.page?.options || []) as any[],
    verified: Boolean(state.org?.verified_at),
    currentCompany: currentCompany || null,
    pendingCompany: pendingCompany || null,
    reload,
  };
}

const RESULT_ROW: Record<string, { icon: IconName; color: string; status: string }> = {
  passed: { icon: 'done', color: 'var(--fm-green)', status: 'Approved' },
  skipped: { icon: 'done', color: 'var(--fm-green)', status: 'Not required' },
  pending: { icon: 'runway', color: 'var(--fm-amber-ink)', status: 'In review' },
  failed: { icon: 'warning', color: 'var(--fm-amber-ink)', status: 'Not approved' },
};

const STATUS_TEXT: Record<string, string> = {
  pending: 'Under review',
  verified: 'Verified',
  rejected: 'Not approved',
  expired: 'Expired',
  revoked: 'Revoked',
};

const BLOCKED_TEXT: Record<string, string> = {
  PENDING: 'A request of this type is already under review.',
  ROLE: 'Only organization owners and admins can request verification.',
};

export function VerificationTab({ v, onRequest }: { v: any; onRequest: (opt: any) => void }) {
  const TypedLoading = LoadingBlock as any;
  const TypedError = ErrorBlock as any;

  if (v.loading && !v.page) return <TypedLoading label="Loading verification status" />;
  if (v.error) return <TypedError title="Could not load your verification status" message={v.error} onRetry={v.reload} />;
  if (!v.org) {
    return (
      <p style={{ borderRadius: 'var(--fm-r-sm)', border: '1px dashed var(--fm-border)', background: 'var(--fm-surface)', padding: 16, color: 'var(--fm-muted)', fontSize: 13 }}>
        You do not belong to an active employer or startup organization, so there is nothing to verify yet.
      </p>
    );
  }

  const latest: any[] = [];
  for (const item of v.items) if (!latest.some((l) => l.verification_type === item.verification_type)) latest.push(item);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {latest.length === 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, borderRadius: 'var(--fm-r-sm)', border: '1px dashed var(--fm-border)', background: 'var(--fm-surface)', padding: 14 }}>
          <Icon name="help" size={16} />
          <div>
            <p style={{ margin: 0, fontWeight: 600, color: 'var(--fm-ink)', fontSize: 13 }}>No verification requested yet</p>
            <p className="fm-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>Submit your company documents below to get the verified badge.</p>
          </div>
        </div>
      )}

      {latest.map((req) => (
        <div key={req.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <p style={{ margin: 0, fontWeight: 600, color: 'var(--fm-ink)', fontSize: 13 }}>
              {typeLabel(req.verification_type)} verification · {STATUS_TEXT[req.status] || req.status}
            </p>
            <p className="fm-muted" style={{ margin: 0, fontSize: 12 }}>
              Submitted {fmtDay(req.submitted_at)}
              {req.status === 'verified' && req.expires_at && ` · Valid until ${fmtDay(req.expires_at)}`}
              {req.status === 'expired' && req.expires_at && ` · Expired ${fmtDay(req.expires_at)}`}
            </p>
          </div>
          {req.applicant_message && (req.status === 'rejected' || req.status === 'revoked') && (
            <div style={{ borderRadius: 'var(--fm-r-sm)', border: '1px solid var(--fm-amber-border)', background: 'var(--fm-amber-soft)', padding: 12, color: 'var(--fm-amber-ink)', fontSize: 12 }}>
              <p style={{ margin: 0, fontWeight: 600 }}>Message from the Forma trust team</p>
              <p style={{ margin: '4px 0 0' }}>{req.applicant_message}</p>
            </div>
          )}
          {req.checks.map((c: any) => {
            const row = RESULT_ROW[c.result] || RESULT_ROW.pending;
            const decided = req.status !== 'pending' && req.reviewed_at;
            return (
              <div
                key={c.check_name}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderRadius: 'var(--fm-r-sm)',
                  border: '1px solid var(--fm-border)',
                  background: 'var(--fm-surface)',
                  padding: 12,
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ color: row.color, display: 'inline-flex' }}>
                    <Icon name={row.icon} size={16} />
                  </span>
                  <div>
                    <p style={{ margin: 0, fontWeight: 600, color: 'var(--fm-ink)', fontSize: 13 }}>{checkLabel(c.check_name)}</p>
                    <p className="fm-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                      {c.requires_document
                        ? c.evidence_state === 'deleted'
                          ? 'Document deleted after submission'
                          : 'Document submitted'
                        : 'Reviewed by the trust team'}
                      {decided && c.result === 'passed' ? ` · Verified ${fmtDay(req.reviewed_at)}` : ''}
                    </p>
                  </div>
                </div>
                <span style={{ fontWeight: 600, fontSize: 12, color: row.color }}>{row.status}</span>
              </div>
            );
          })}
        </div>
      ))}

      {v.options.map((opt: any) => {
        const renewal = v.items.some((i: any) => i.verification_type === opt.verification_type && i.status === 'verified');
        return (
          <div
            key={opt.verification_type}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              borderRadius: 'var(--fm-r-sm)',
              border: '1px solid var(--fm-border)',
              background: 'var(--fm-bg)',
              padding: 12,
            }}
          >
            <div>
              <p style={{ margin: 0, fontWeight: 600, color: 'var(--fm-ink)', fontSize: 13 }}>{typeLabel(opt.verification_type)} verification</p>
              <p className="fm-muted" style={{ margin: '2px 0 0', fontSize: 12 }}>
                {opt.can_submit
                  ? `Needs: ${opt.checks.filter((c: any) => c.requires_document).map((c: any) => checkLabel(c.check_name)).join(', ') || 'no documents'}.`
                  : opt.blocked_reason === 'VERIFIED'
                    ? `Verified. Renewal opens ${fmtDay(opt.renewal_opens_at)}.`
                    : BLOCKED_TEXT[opt.blocked_reason] || 'Not available right now.'}
              </p>
            </div>
            {opt.can_submit && (
              <Button variant="primary" onClick={() => onRequest(opt)}>
                <Icon name="upload" size={14} />
                {renewal ? 'Renew verification' : 'Request verification'}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function documentErrors(err: any, documents: Array<{ check_name: string }>) {
  const out: Record<string, string> = {};
  for (const d of Array.isArray(err?.details) ? err.details : []) {
    const loc = (Array.isArray(d.loc) ? d.loc : []).filter((p: unknown) => p !== 'body');
    if (loc[0] === 'documents' && typeof loc[1] === 'number' && documents[loc[1]]) {
      out[documents[loc[1]].check_name] = d.msg || 'Invalid document.';
    } else if (loc[0] === 'documents') {
      out._documents = d.msg || 'Check the attached documents.';
    } else if (loc[0] === 'verification_type') {
      out._type = d.msg || 'Choose a verification type.';
    }
  }
  return out;
}

export function RequestVerificationModal({ org, option, onClose, onSubmitted }: { org: any; option: any; onClose: () => void; onSubmitted: (created: any) => void }) {
  const docChecks: any[] = option.checks.filter((c: any) => c.requires_document);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [step, setStep] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing: Record<string, string> = {};
    for (const c of docChecks) if (!files[c.check_name]) missing[c.check_name] = 'Attach a file for this check.';
    setErrors(missing);
    setFormError('');
    if (Object.keys(missing).length) return;
    const documents: Array<{ check_name: string; file_id: string }> = [];
    try {
      for (const c of docChecks) {
        const file = files[c.check_name]!;
        setStep(`Uploading ${checkLabel(c.check_name)}…`);
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        const kind = IMAGE_EXT.includes(ext) ? 'image' : 'document';
        try {
          const uploaded = await api.files.uploadOrganization(org.id, kind, file);
          documents.push({ check_name: c.check_name, file_id: uploaded.id });
        } catch (err: any) {
          setErrors({ [c.check_name]: err?.details?.[0]?.msg || err?.message || 'Upload failed.' });
          setStep('');
          return;
        }
      }
      setStep('Submitting request…');
      const created = await api.verifications.submitOrganization(org.id, {
        verification_type: option.verification_type,
        documents,
      });
      onSubmitted(created);
    } catch (err: any) {
      const fields = documentErrors(err, documents);
      setErrors(fields);
      if (!Object.keys(fields).some((k) => !k.startsWith('_'))) {
        setFormError(fields._documents || fields._type || err?.message || 'The request could not be submitted.');
      }
      setStep('');
    }
  };

  const busy = Boolean(step);
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title={`Request ${typeLabel(option.verification_type)} Verification`}
      description={`Documents for ${org.name} are stored privately and reviewed by the Forma trust team. You will get an e-mail when the review is done.`}
    >
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {docChecks.map((c) => (
          <div key={c.check_name}>
            <label htmlFor={`doc-${c.check_name}`} style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--fm-ink)', marginBottom: 6 }}>
              {checkLabel(c.check_name)}
            </label>
            <input
              id={`doc-${c.check_name}`}
              type="file"
              accept={ACCEPT}
              disabled={busy}
              onChange={(e) => setFiles({ ...files, [c.check_name]: e.target.files?.[0] || null })}
              aria-invalid={Boolean(errors[c.check_name])}
              style={{ display: 'block', width: '100%', fontSize: 12, color: 'var(--fm-muted)' }}
            />
            <FieldError>{errors[c.check_name]}</FieldError>
          </div>
        ))}
        {option.checks.some((c: any) => !c.requires_document) && (
          <p className="fm-muted" style={{ margin: 0, fontSize: 11 }}>
            Also checked by the trust team: {option.checks.filter((c: any) => !c.requires_document).map((c: any) => checkLabel(c.check_name)).join(', ')}.
          </p>
        )}
        {formError && (
          <p role="alert" style={{ margin: 0, fontSize: 12, color: 'var(--fm-amber-ink)' }}>
            {formError}
          </p>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {step || 'Submit verification request'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
