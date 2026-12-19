'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import {
  formatDate,
  MENTORSHIP_STATUS_LABEL,
  SESSION_STATUS_LABEL,
} from '@/lib/mentorship-labels';
import {
  AppShell,
  Badge,
  Card,
  EmptyState,
  Icon,
  PageHeader,
  ToastProvider,
} from '@/components/ui/index';
import { MentorshipBillingSkeleton } from './loading';

type BillingMentorship = {
  id: string;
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

function MentorshipBillingContent() {
  const params = useParams<{ mentorshipId: string }>();
  const mentorshipId = params?.mentorshipId || '';
  const { user } = useAuth() as { user: { display_name?: string | null; avatar_url?: string | null } | null };

  const [phase, setPhase] = useState<'loading' | 'ready' | 'notfound' | 'error'>('loading');
  const [error, setError] = useState('');
  const [mentorship, setMentorship] = useState<BillingMentorship | null>(null);
  const [sessions, setSessions] = useState<BillingSession[]>([]);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!mentorshipId) {
      setPhase('notfound');
      return undefined;
    }
    let alive = true;
    setPhase('loading');
    setError('');

    (async () => {
      try {
        const m = await api.mentorships.get(mentorshipId);
        if (!alive) return;
        setMentorship(m as BillingMentorship);

        const sessionsRes = await api.sessions.forMentorship(mentorshipId, { limit: 50 }).catch(() => ({ items: [] }));
        if (!alive) return;
        setSessions((sessionsRes?.items || []) as BillingSession[]);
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

  const billedSessions = sessions.filter((s) => s.fee_amount && Number(s.fee_amount) > 0);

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

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 'var(--fm-gap)', alignItems: 'start' }}>
            <div style={{ gridColumn: 'span 2', display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
              <Card variant="lg">
                <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--fm-ink)' }}>
                  Mentorship agreement
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                  {[
                    ['Mentor', mentorship.mentor?.display_name || 'Mentor'],
                    [
                      'Fee model',
                      mentorship.fee_amount
                        ? `${mentorship.currency || 'INR'} ${mentorship.fee_amount} per session`
                        : 'Standard / No session fee recorded',
                    ],
                    ['Cadence', mentorship.cadence || 'Flexible'],
                    ['Advisory / equity', mentorship.equity_pct ? `${mentorship.equity_pct}% equity` : 'None requested'],
                    ['Start date', mentorship.started_on ? formatDate(mentorship.started_on) : formatDate(mentorship.created_at)],
                    ['Status', (MENTORSHIP_STATUS_LABEL as Record<string, string>)[mentorship.status] || mentorship.status],
                  ].map(([label, val]) => (
                    <div
                      key={label}
                      style={{
                        borderRadius: 'var(--fm-r-sm)',
                        background: 'var(--fm-bg)',
                        padding: 12,
                      }}
                    >
                      <div className="fm-muted" style={{ fontSize: 11 }}>{label}</div>
                      <div style={{ marginTop: 4, fontSize: 13, fontWeight: 600, color: 'var(--fm-ink)' }}>{val}</div>
                    </div>
                  ))}
                </div>

                {mentorship.terms && (
                  <div
                    style={{
                      marginTop: 14,
                      borderRadius: 'var(--fm-r-sm)',
                      border: '1px solid var(--fm-border)',
                      background: 'var(--fm-surface)',
                      padding: 12,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ fontWeight: 600, color: 'var(--fm-ink)' }}>Terms & Notes</div>
                    <p className="fm-muted" style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                      {mentorship.terms}
                    </p>
                  </div>
                )}

                <div
                  style={{
                    marginTop: 14,
                    borderRadius: 'var(--fm-r-sm)',
                    border: '1px solid var(--fm-amber-border)',
                    background: 'var(--fm-amber-soft)',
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
                {billedSessions.length === 0 ? (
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
                          <th style={{ padding: '10px 8px' }}>Fee</th>
                          <th style={{ padding: '10px 8px' }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {billedSessions.map((s) => (
                          <tr key={s.id} style={{ borderBottom: '1px solid var(--fm-border)' }}>
                            <td style={{ padding: '10px 8px', color: 'var(--fm-ink)' }}>{formatDate(s.scheduled_at)}</td>
                            <td style={{ padding: '10px 8px', color: 'var(--fm-ink)' }}>{s.topic || 'Mentoring Session'}</td>
                            <td style={{ padding: '10px 8px', fontWeight: 600, color: 'var(--fm-ink)' }}>
                              {s.currency || mentorship.currency || 'INR'} {s.fee_amount}
                            </td>
                            <td style={{ padding: '10px 8px' }}>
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
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
              <Card>
                <h2 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 700, color: 'var(--fm-ink)' }}>Billing details</h2>
                <div className="fm-muted" style={{ fontSize: 12 }}>Currency</div>
                <div style={{ marginTop: 4, fontSize: 22, fontWeight: 700, color: 'var(--fm-ink)' }}>
                  {mentorship.currency || 'INR'}
                </div>
                <p className="fm-muted" style={{ margin: '10px 0 0', fontSize: 12, lineHeight: 1.5 }}>
                  Invoices and session confirmations are generated automatically upon completion of each mentoring session.
                </p>
              </Card>

              <Card>
                <h2 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 700, color: 'var(--fm-ink)' }}>Payment method</h2>
                <p className="fm-muted" style={{ margin: '0 0 12px', fontSize: 12, lineHeight: 1.5 }}>
                  Payments are processed securely via platform checkout upon session confirmation.
                </p>
                <Link href="/startup/sessions" className="fm-btn fm-btn--light" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  Review sessions <Icon name="next" size={14} />
                </Link>
              </Card>
            </div>
          </div>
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
