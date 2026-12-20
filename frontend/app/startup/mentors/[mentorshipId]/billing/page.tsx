'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import {
  formatDate,
  formatMoney,
  MENTORSHIP_STATUS_LABEL,
  SESSION_STATUS_LABEL,
} from '@/lib/mentorship-labels';
import {
  AGREEMENT_CADENCE_LABEL,
  AgreementTermsDialog,
  SignAgreementDialog,
  TerminateAgreementDialog,
  agreementEquityText,
  agreementFeeText,
  agreementStatusLabel,
  agreementTermsText,
} from '@/components/agreement-ui';
import {
  AppShell,
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  PageHeader,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { MentorshipBillingSkeleton } from './loading';

type BillingMentorship = {
  id: string;
  startup_org_id?: string | null;
  status: string;
  started_on?: string | null;
  cadence?: string | null;
  fee_amount?: number | string | null;
  currency?: string | null;
  equity_pct?: number | string | null;
  terms?: string | null;
  created_at: string;
  mentor?: {
    display_name?: string | null;
  } | null;
};

type BillingAgreement = {
  id: string;
  version?: number | null;
  status: string;
  phase?: string | null;
  proposed_by_side?: string;
  agreement_type: string;
  fee_amount?: number | string | null;
  currency: string;
  equity_pct?: number | string | null;
  cadence?: string | null;
  starts_on?: string | null;
  ends_on?: string | null;
  terms?: string | null;
  change_reason?: string | null;
  startup_signed_at?: string | null;
  startup_signed_by_name?: string | null;
  mentor_signed_at?: string | null;
  ended_at?: string | null;
  end_reason?: string | null;
  created_at: string;
  can_edit?: boolean;
  can_sign?: boolean;
  can_terminate?: boolean;
};

type BillingSession = {
  id: string;
  topic?: string | null;
  status: string;
  scheduled_at: string;
  fee_amount?: number | string | null;
  currency?: string | null;
};

function sessionBadgeVariant(status: string): 'soft' | 'warn' | 'neutral' {
  if (status === 'completed' || status === 'confirmed') return 'soft';
  if (status === 'cancelled' || status === 'no_show') return 'warn';
  return 'neutral';
}

function agreementBadgeVariant(a: BillingAgreement): 'soft' | 'warn' | 'neutral' {
  if (a.status === 'signed' && a.phase !== 'expired') return 'soft';
  if (a.status === 'sent' || a.status === 'draft') return 'warn';
  return 'neutral';
}

function formatCadence(cadence?: string | null): string {
  if (!cadence) return 'Flexible';
  return (AGREEMENT_CADENCE_LABEL as Record<string, string>)[cadence] || cadence;
}

function formatPeriod(startsOn?: string | null, endsOn?: string | null): string {
  if (!startsOn && !endsOn) return 'Open-ended';
  return `${startsOn ? formatDate(startsOn) : 'Open start'} – ${endsOn ? formatDate(endsOn) : 'open-ended'}`;
}

function MentorshipBillingContent() {
  const params = useParams<{ mentorshipId: string }>();
  const mentorshipId = params?.mentorshipId || '';
  const { user } = useAuth() as { user: { display_name?: string | null; avatar_url?: string | null } | null };
  const { toast } = useToast();

  const [phase, setPhase] = useState<'loading' | 'ready' | 'notfound' | 'error'>('loading');
  const [error, setError] = useState('');
  const [mentorship, setMentorship] = useState<BillingMentorship | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [agreements, setAgreements] = useState<BillingAgreement[]>([]);
  const [agreementsForbidden, setAgreementsForbidden] = useState(false);
  const [sessions, setSessions] = useState<BillingSession[]>([]);
  const [sessionsError, setSessionsError] = useState('');
  const [modal, setModal] = useState<'' | 'propose' | 'edit' | 'sign' | 'terminate'>('');
  const [actionBusy, setActionBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!mentorshipId) {
      setPhase('notfound');
      return undefined;
    }
    let alive = true;
    setPhase('loading');
    setError('');
    setAgreementsForbidden(false);
    setSessionsError('');

    (async () => {
      try {
        const m = await api.mentorships.get(mentorshipId);
        if (!alive) return;
        const bm = m as BillingMentorship;
        setMentorship(bm);

        const [sessionsRes, agreementsRes, orgsRes] = await Promise.allSettled([
          api.sessions.forMentorship(mentorshipId, { limit: 50 }),
          api.agreements.forMentorship(mentorshipId, { limit: 50 }),
          api.organizations.mine(),
        ]);
        if (!alive) return;

        if (orgsRes.status === 'fulfilled' && bm.startup_org_id) {
          setRole(orgsRes.value.find((o) => o.id === bm.startup_org_id)?.my_role || null);
        } else {
          setRole(null);
        }

        if (sessionsRes.status === 'fulfilled') {
          setSessions((sessionsRes.value?.items || []) as BillingSession[]);
        } else {
          setSessions([]);
          setSessionsError(
            sessionsRes.reason instanceof ApiError
              ? sessionsRes.reason.message
              : 'Could not load session billing records.',
          );
        }

        if (agreementsRes.status === 'fulfilled') {
          setAgreements((agreementsRes.value?.items || []) as BillingAgreement[]);
        } else if (
          agreementsRes.reason instanceof ApiError &&
          agreementsRes.reason.status === 403
        ) {
          setAgreements([]);
          setAgreementsForbidden(true);
        } else {
          setAgreements([]);
        }

        setPhase('ready');
      } catch (err) {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 404) {
          setPhase('notfound');
          setError('Mentorship engagement not found.');
        } else {
          setPhase('error');
          setError(err instanceof ApiError ? err.message : 'Could not load mentorship agreement.');
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [mentorshipId, reload]);

  const currentAgreement = agreements.find((a) => a.status === 'signed') || null;
  const pendingAgreement =
    agreements.find((a) => a.status === 'draft') ||
    agreements.find((a) => a.status === 'sent') ||
    null;

  const canAct =
    Boolean(mentorship) &&
    (mentorship?.status === 'active' || mentorship?.status === 'paused') &&
    (role === 'owner' ||
      role === 'admin' ||
      Boolean(currentAgreement?.can_terminate || pendingAgreement?.can_sign || pendingAgreement?.can_edit));

  const onAgreementDone = (_: unknown, msg: string) => {
    setModal('');
    toast({ title: msg, variant: 'default' });
    setReload((n) => n + 1);
  };

  const handleSendDraft = async () => {
    if (!pendingAgreement || actionBusy) return;
    setActionBusy(true);
    try {
      await api.agreements.send(pendingAgreement.id);
      toast({ title: 'Proposal sent for signature.', variant: 'default' });
      setReload((n) => n + 1);
    } catch (err) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not send the draft.',
        variant: 'warn',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const displayCurrency = currentAgreement?.currency || pendingAgreement?.currency || mentorship?.currency || 'INR';
  const feeModelText = currentAgreement
    ? agreementFeeText(currentAgreement)
    : mentorship?.fee_amount && Number(mentorship.fee_amount) > 0
      ? `${formatMoney(mentorship.fee_amount, mentorship.currency || 'INR')} / session`
      : 'No session fee recorded';
  const equityText = currentAgreement
    ? agreementEquityText(currentAgreement)
    : mentorship?.equity_pct && Number(mentorship.equity_pct) > 0
      ? `${Number(mentorship.equity_pct)}% advisory equity`
      : 'None requested';
  const cadenceText = formatCadence(currentAgreement?.cadence || mentorship?.cadence);
  const termsText = currentAgreement?.terms || mentorship?.terms || null;

  const billedSessions = sessions.filter((s) => s.fee_amount && Number(s.fee_amount) > 0);
  const completedTotal = billedSessions
    .filter((s) => s.status === 'completed')
    .reduce((sum, s) => sum + Number(s.fee_amount), 0);
  const upcomingTotal = billedSessions
    .filter((s) => s.status === 'scheduled' || s.status === 'confirmed')
    .reduce((sum, s) => sum + Number(s.fee_amount), 0);
  const completedBilledCount = billedSessions.filter((s) => s.status === 'completed').length;

  return (
    <AppShell
      role="startup"
      userName={user?.display_name || undefined}
      userAvatarUrl={user?.avatar_url || undefined}
    >
      {phase === 'loading' ? (
        <MentorshipBillingSkeleton />
      ) : phase === 'notfound' ? (
        <EmptyState
          icon="documents"
          title="Agreement not found"
          description="This mentorship agreement does not exist or you do not have permission to access it."
          actionLabel="Back to mentors overview"
          actionHref="/startup/mentors"
        />
      ) : phase === 'error' || !mentorship ? (
        <EmptyState
          icon="warning"
          title="Could not load agreement"
          description={error || 'An unexpected error occurred.'}
          actionLabel="Retry"
          onAction={() => setReload((n) => n + 1)}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
          <PageHeader
            breadcrumbs={[
              { label: 'Startup', href: '/startup/dashboard' },
              { label: 'Mentors', href: '/startup/mentors' },
              { label: mentorship.mentor?.display_name || 'Workspace', href: `/startup/mentors/${mentorship.id}` },
              { label: 'Agreement & billing' },
            ]}
            title="Agreement & payments"
            subtitle="Review fees, terms and session invoices for this mentorship."
            actions={
              <Link href={`/startup/mentors/${mentorship.id}`} className="fm-btn fm-btn--ghost">
                Back to workspace
              </Link>
            }
          />

          <div className="fm-row" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: '1.6 1 460px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
              <Card variant="lg">
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--fm-ink)' }}>
                    Mentorship agreement
                  </h2>
                  {currentAgreement ? (
                    <Badge variant={agreementBadgeVariant(currentAgreement)}>
                      {agreementStatusLabel(currentAgreement)} · Version {currentAgreement.version}
                    </Badge>
                  ) : pendingAgreement ? (
                    <Badge variant={agreementBadgeVariant(pendingAgreement)}>
                      {agreementStatusLabel(pendingAgreement)}
                      {pendingAgreement.version ? ` · Version ${pendingAgreement.version}` : ''}
                    </Badge>
                  ) : (
                    <Badge variant="neutral">Requested terms</Badge>
                  )}
                </div>

                {agreementsForbidden ? (
                  <div
                    style={{
                      marginBottom: 14,
                      borderRadius: 'var(--fm-r-sm)',
                      border: '1px solid var(--fm-border)',
                      background: 'var(--fm-bg)',
                      padding: '10px 12px',
                      fontSize: 12,
                      color: 'var(--fm-muted)',
                    }}
                  >
                    Formal agreement versions are visible to startup owners, admins and members.
                  </div>
                ) : null}

                {pendingAgreement && (
                  <div
                    style={{
                      marginBottom: 14,
                      borderRadius: 'var(--fm-r-sm)',
                      border: '1px solid var(--fm-amber-border)',
                      background: 'var(--fm-amber-bg)',
                      padding: '12px 14px',
                      fontSize: 13,
                      lineHeight: 1.5,
                      color: 'var(--fm-amber-ink)',
                    }}
                  >
                    <div style={{ fontWeight: 700 }}>
                      {pendingAgreement.status === 'draft'
                        ? 'Your team has an unsent draft'
                        : `Version ${pendingAgreement.version} is awaiting signature`}
                    </div>
                    <div style={{ marginTop: 4, fontSize: 12, overflowWrap: 'anywhere' }}>
                      {agreementTermsText(pendingAgreement)}
                      {pendingAgreement.equity_pct && Number(pendingAgreement.equity_pct) > 0
                        ? ` · ${agreementEquityText(pendingAgreement)}`
                        : ''}
                    </div>
                    {pendingAgreement.change_reason && (
                      <div style={{ marginTop: 4, fontSize: 12, overflowWrap: 'anywhere' }}>
                        What changed: {pendingAgreement.change_reason}
                      </div>
                    )}
                    <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                      {pendingAgreement.can_sign && (
                        <Button variant="dark" onClick={() => setModal('sign')}>
                          Review &amp; sign
                        </Button>
                      )}
                      {pendingAgreement.can_edit && (
                        <>
                          <Button variant="ghost" onClick={() => setModal('edit')}>
                            Edit draft
                          </Button>
                          <Button
                            variant="primary"
                            loading={actionBusy}
                            disabled={actionBusy}
                            onClick={handleSendDraft}
                          >
                            Send for signature
                          </Button>
                        </>
                      )}
                      {!pendingAgreement.can_sign && !pendingAgreement.can_edit && pendingAgreement.startup_signed_at && (
                        <span style={{ fontSize: 12, fontWeight: 600 }}>
                          Your team has signed; waiting for the mentor.
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {canAct && (
                  <div style={{ marginBottom: 14, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                    {!pendingAgreement?.can_edit && (
                      <Button variant="sm" onClick={() => setModal('propose')}>
                        {currentAgreement || pendingAgreement ? 'Propose change' : 'Propose terms'}
                      </Button>
                    )}
                    {currentAgreement?.can_terminate && (
                      <button
                        type="button"
                        onClick={() => setModal('terminate')}
                        className="fm-btn fm-btn--ghost"
                        style={{ color: '#B42318', borderColor: '#F1C6C1' }}
                      >
                        End agreement
                      </button>
                    )}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                  {[
                    ['Mentor', mentorship.mentor?.display_name || 'Mentor'],
                    ['Fee model', feeModelText],
                    ['Cadence', cadenceText],
                    ['Advisory / equity', equityText],
                    [
                      currentAgreement ? 'Agreement period' : 'Start date',
                      currentAgreement
                        ? formatPeriod(currentAgreement.starts_on, currentAgreement.ends_on)
                        : mentorship.started_on
                          ? formatDate(mentorship.started_on)
                          : formatDate(mentorship.created_at),
                    ],
                    ['Mentorship status', (MENTORSHIP_STATUS_LABEL as Record<string, string>)[mentorship.status] || mentorship.status],
                  ].map(([label, val]) => (
                    <div
                      key={label}
                      style={{
                        borderRadius: 'var(--fm-r-sm)',
                        background: 'var(--fm-bg)',
                        padding: 12,
                        minWidth: 0,
                      }}
                    >
                      <div className="fm-muted" style={{ fontSize: 11 }}>{label}</div>
                      <div style={{ marginTop: 4, fontSize: 13, fontWeight: 600, color: 'var(--fm-ink)', overflowWrap: 'anywhere' }}>
                        {val}
                      </div>
                    </div>
                  ))}
                </div>

                {currentAgreement?.startup_signed_at && (
                  <p className="fm-muted" style={{ margin: '12px 0 0', fontSize: 12 }}>
                    Signed by your team on {formatDate(currentAgreement.startup_signed_at)}
                    {currentAgreement.startup_signed_by_name ? ` (${currentAgreement.startup_signed_by_name})` : ''}
                    {currentAgreement.mentor_signed_at ? ` · Mentor signed ${formatDate(currentAgreement.mentor_signed_at)}` : ''}
                  </p>
                )}

                {termsText && (
                  <div
                    style={{
                      marginTop: 14,
                      borderRadius: 'var(--fm-r-sm)',
                      border: '1px solid var(--fm-border)',
                      background: 'var(--fm-surface)',
                      padding: 12,
                      fontSize: 13,
                    }}
                  >
                    <div style={{ fontWeight: 600, color: 'var(--fm-ink)' }}>Scope &amp; terms</div>
                    <p className="fm-muted" style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.55 }}>
                      {termsText}
                    </p>
                  </div>
                )}

                <div
                  style={{
                    marginTop: 14,
                    borderRadius: 'var(--fm-r-sm)',
                    border: '1px solid var(--fm-amber-border)',
                    background: 'var(--fm-amber-bg)',
                    padding: '10px 12px',
                    fontSize: 12,
                    lineHeight: 1.5,
                    color: 'var(--fm-amber-ink)',
                  }}
                >
                  Review equity or advisory terms with a lawyer. The platform records terms but does not give legal advice.
                </div>
              </Card>

              <Card variant="lg">
                <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--fm-ink)' }}>
                  Session payments
                </h2>
                {sessionsError ? (
                  <EmptyState
                    icon="warning"
                    title="Could not load session payments"
                    description={sessionsError}
                    actionLabel="Retry"
                    onAction={() => setReload((n) => n + 1)}
                  />
                ) : billedSessions.length === 0 ? (
                  <EmptyState
                    icon="billing"
                    title="No billed sessions yet"
                    description="Paid session invoices will appear here once sessions are billed."
                    actionLabel="Review sessions"
                    actionHref="/startup/sessions"
                  />
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', minWidth: 480, borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--fm-border)', textAlign: 'left', color: 'var(--fm-muted)', fontSize: 12 }}>
                          <th style={{ padding: '10px 8px' }}>Date</th>
                          <th style={{ padding: '10px 8px' }}>Session</th>
                          <th style={{ padding: '10px 8px', textAlign: 'right' }}>Fee</th>
                          <th style={{ padding: '10px 8px' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {billedSessions.map((s) => (
                          <tr key={s.id} style={{ borderBottom: '1px solid var(--fm-border)' }}>
                            <td style={{ padding: '10px 8px', color: 'var(--fm-ink)', whiteSpace: 'nowrap' }}>
                              {formatDate(s.scheduled_at)}
                            </td>
                            <td style={{ padding: '10px 8px', color: 'var(--fm-ink)', overflowWrap: 'anywhere' }}>
                              {s.topic || 'Mentoring Session'}
                            </td>
                            <td style={{ padding: '10px 8px', fontWeight: 600, color: 'var(--fm-ink)', textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                              {formatMoney(s.fee_amount, s.currency || displayCurrency) || `${s.currency || displayCurrency} ${s.fee_amount}`}
                            </td>
                            <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>
                              <Badge variant={sessionBadgeVariant(s.status)}>
                                {(SESSION_STATUS_LABEL as Record<string, string>)[s.status] || s.status}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              {agreements.length > 0 && (
                <Card variant="lg">
                  <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--fm-ink)' }}>
                    Agreement history
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {agreements.map((a, idx) => (
                      <div
                        key={a.id}
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '12px 0',
                          borderBottom: idx < agreements.length - 1 ? '1px solid var(--fm-border)' : 'none',
                          fontSize: 13,
                        }}
                      >
                        <div style={{ minWidth: 0, flex: '1 1 240px' }}>
                          <div style={{ fontWeight: 600, color: 'var(--fm-ink)' }}>
                            {a.version ? `Version ${a.version}` : 'Draft'} · {agreementFeeText(a)}
                          </div>
                          <div className="fm-muted" style={{ fontSize: 12, marginTop: 2, overflowWrap: 'anywhere' }}>
                            {formatCadence(a.cadence)}
                            {a.equity_pct && Number(a.equity_pct) > 0 ? ` · ${agreementEquityText(a)}` : ''}
                            {' · '}
                            {formatDate(a.created_at)}
                          </div>
                        </div>
                        <Badge variant={agreementBadgeVariant(a)}>
                          {agreementStatusLabel(a)}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>

            <aside style={{ flex: '1 1 260px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
              <Card>
                <h2 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700, color: 'var(--fm-ink)' }}>Billing summary</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <div className="fm-muted" style={{ fontSize: 12 }}>Completed billed</div>
                    <div style={{ marginTop: 2, fontSize: 22, fontWeight: 700, color: 'var(--fm-ink)', fontVariantNumeric: 'tabular-nums' }}>
                      {formatMoney(completedTotal, displayCurrency) || `${displayCurrency} 0`}
                    </div>
                    <div className="fm-muted" style={{ fontSize: 11, marginTop: 2 }}>
                      {completedBilledCount} completed session{completedBilledCount === 1 ? '' : 's'}
                    </div>
                  </div>
                  <div style={{ borderTop: '1px solid var(--fm-border)', paddingTop: 10 }}>
                    <div className="fm-muted" style={{ fontSize: 12 }}>Upcoming committed</div>
                    <div style={{ marginTop: 2, fontSize: 16, fontWeight: 700, color: 'var(--fm-ink)', fontVariantNumeric: 'tabular-nums' }}>
                      {formatMoney(upcomingTotal, displayCurrency) || `${displayCurrency} 0`}
                    </div>
                  </div>
                  <div style={{ borderTop: '1px solid var(--fm-border)', paddingTop: 10 }}>
                    <div className="fm-muted" style={{ fontSize: 12 }}>Currency</div>
                    <div style={{ marginTop: 2, fontSize: 14, fontWeight: 700, color: 'var(--fm-ink)' }}>
                      {displayCurrency}
                    </div>
                  </div>
                </div>
                <p className="fm-muted" style={{ margin: '12px 0 0', fontSize: 12, lineHeight: 1.5 }}>
                  Invoices and session confirmations are generated automatically upon completion of each mentoring session.
                </p>
              </Card>

              <Card>
                <h2 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 700, color: 'var(--fm-ink)' }}>Payment method</h2>
                <p className="fm-muted" style={{ margin: '0 0 12px', fontSize: 12, lineHeight: 1.5 }}>
                  Payments are processed securely via platform checkout upon session confirmation.
                </p>
                <Link href="/startup/sessions" className="fm-btn fm-btn--ghost" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  Review sessions <Icon name="next" size={14} />
                </Link>
              </Card>
            </aside>
          </div>

          {modal === 'propose' && (
            <AgreementTermsDialog
              title={currentAgreement || pendingAgreement ? 'Propose change' : 'Propose terms'}
              mentorshipId={mentorship.id}
              mentorships={undefined}
              draft={undefined}
              basis={currentAgreement || pendingAgreement || undefined}
              onClose={() => setModal('')}
              onDone={onAgreementDone}
            />
          )}
          {modal === 'edit' && pendingAgreement && (
            <AgreementTermsDialog
              title="Edit draft"
              mentorshipId={mentorship.id}
              mentorships={undefined}
              draft={pendingAgreement}
              basis={undefined}
              onClose={() => setModal('')}
              onDone={onAgreementDone}
            />
          )}
          {modal === 'sign' && pendingAgreement && (
            <SignAgreementDialog
              agreement={pendingAgreement}
              onClose={() => setModal('')}
              onDone={onAgreementDone}
            />
          )}
          {modal === 'terminate' && currentAgreement && (
            <TerminateAgreementDialog
              agreement={currentAgreement}
              onClose={() => setModal('')}
              onDone={onAgreementDone}
            />
          )}
        </div>
      )}
    </AppShell>
  );
}

export default function MentorshipBillingPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<AppShell role="startup"><MentorshipBillingSkeleton /></AppShell>}>
        <MentorshipBillingContent />
      </Suspense>
    </ToastProvider>
  );
}
