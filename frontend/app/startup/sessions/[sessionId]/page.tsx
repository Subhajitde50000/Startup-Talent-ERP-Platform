'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, ApiError } from '@/lib/api/client';
import SessionReview from '@/components/session-review';
import {
  MENTORSHIP_STATUS_LABEL,
  SESSION_STATUS_LABEL,
  formatInstant,
  getSessionJoinDestination,
} from '@/lib/mentorship-labels';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  FilterChips,
  Icon,
  Modal,
  PageHeader,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { StartupSessionDetailSkeletonContent } from './loading';

type SessionTab = 'Notes' | 'Summary';

interface SessionDetail {
  id: string;
  mentorship_id: string;
  topic?: string | null;
  scheduled_at: string;
  duration_min: number;
  session_type?: string | null;
  status: string;
  can_join?: boolean;
  meeting_url?: string | null;
  room_name?: string | null;
  cancelled_reason?: string | null;
  summary?: string | null;
  action_items: string[];
  attendees: Array<{ display_name: string }>;
}

interface MentorshipInfo {
  id: string;
  status: string;
  cadence?: string | null;
  mentor?: {
    display_name?: string | null;
  } | null;
}

const SessionReviewWidget = SessionReview as unknown as React.ComponentType<{
  session: SessionDetail;
}>;

export default function StartupSessionDetailPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<StartupSessionDetailSkeletonContent />}>
        <StartupSessionDetailContent />
      </Suspense>
    </ToastProvider>
  );
}

function StartupSessionDetailContent() {
  const params = useParams();
  const router = useRouter();
  const sessionId = typeof params?.sessionId === 'string' ? params.sessionId : undefined;
  const { toast } = useToast();

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [mentorship, setMentorship] = useState<MentorshipInfo | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error' | 'notfound'>('loading');
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<SessionTab>('Notes');
  const [notes, setNotes] = useState('');

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelErr, setCancelErr] = useState('');

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('16:00');
  const [rescheduleErr, setRescheduleErr] = useState('');
  const [savingReschedule, setSavingReschedule] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    if (!sessionId) return;
    setPhase('loading');
    try {
      const data = (await api.sessions.get(sessionId)) as SessionDetail;
      setSession(data);
      if (data.scheduled_at) {
        const dt = new Date(data.scheduled_at);
        setRescheduleDate(dt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }));
        const timeStr = dt.toLocaleTimeString('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
        });
        setRescheduleTime(timeStr);
      }
      try {
        const m = (await api.mentorships.get(data.mentorship_id)) as MentorshipInfo;
        setMentorship(m);
      } catch {
        setMentorship(null);
      }
      setPhase('ready');
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 404) {
        setPhase('notfound');
        return;
      }
      setLoadError(err instanceof ApiError ? err.message : 'Could not load this session.');
      setPhase('error');
    }
  }, [sessionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const doConfirm = async () => {
    if (!session) return;
    setConfirming(true);
    try {
      const updated = (await api.sessions.confirm(session.id)) as SessionDetail;
      setSession(updated);
      toast({ title: 'Session accepted and confirmed.' });
    } catch (err: unknown) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not accept the session.',
      });
    } finally {
      setConfirming(false);
    }
  };

  const doReschedule = async () => {
    if (!session) return;
    setRescheduleErr('');
    if (!rescheduleDate || !rescheduleTime) {
      setRescheduleErr('Please pick a date and time.');
      return;
    }
    const iso = new Date(`${rescheduleDate}T${rescheduleTime}:00+05:30`).toISOString();
    setSavingReschedule(true);
    try {
      const updated = (await api.sessions.reschedule(session.id, {
        scheduled_at: iso,
      })) as SessionDetail;
      setSession(updated);
      setRescheduleOpen(false);
      toast({ title: 'Change request submitted. Session moved to the new time.' });
    } catch (err: unknown) {
      setRescheduleErr(
        err instanceof ApiError ? err.message : 'Could not change session time.'
      );
    } finally {
      setSavingReschedule(false);
    }
  };

  const doCancel = async () => {
    if (!session) return;
    setCancelErr('');
    if (cancelReason.trim().length < 3) {
      setCancelErr('Please give a reason of at least 3 characters.');
      return;
    }
    try {
      const updated = (await api.sessions.cancel(session.id, {
        reason: cancelReason.trim(),
      })) as SessionDetail;
      setSession(updated);
      setCancelOpen(false);
      toast({ title: 'Session cancelled.' });
    } catch (err: unknown) {
      setCancelErr(err instanceof ApiError ? err.message : 'Could not cancel the session.');
    }
  };

  if (phase === 'loading') {
    return (
      <AppShell role="startup">
        <StartupSessionDetailSkeletonContent />
      </AppShell>
    );
  }

  if (phase === 'notfound') {
    return (
      <AppShell role="startup">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <PageHeader
            breadcrumbs={[
              { label: 'Startup', href: '/startup/dashboard' },
              { label: 'Sessions', href: '/startup/sessions' },
              { label: 'Unavailable' },
            ]}
            title="Session not found"
          />
          <Card>
            <EmptyState
              icon="calendar"
              title="Session not found"
              description="It may have been removed, or you are not part of this mentorship."
              actionLabel="Back to sessions"
              actionHref="/startup/sessions"
            />
          </Card>
        </div>
      </AppShell>
    );
  }

  if (phase === 'error' || !session) {
    return (
      <AppShell role="startup">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <PageHeader
            breadcrumbs={[
              { label: 'Startup', href: '/startup/dashboard' },
              { label: 'Sessions', href: '/startup/sessions' },
              { label: 'Session' },
            ]}
            title="Could not load session"
          />
          <Banner
            action={
              <Button variant="sm" onClick={() => void load()}>
                Retry
              </Button>
            }
          >
            {loadError || 'Could not load this session.'}
          </Banner>
        </div>
      </AppShell>
    );
  }

  const mentor = mentorship?.mentor;
  const isCancelled = session.status === 'cancelled';

  return (
    <AppShell role="startup">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Startup', href: '/startup/dashboard' },
            { label: 'Sessions', href: '/startup/sessions' },
            { label: session.topic || 'Session' },
          ]}
          title={session.topic || 'Session'}
          subtitle={`${formatInstant(session.scheduled_at)} IST · ${session.duration_min} minutes · ${
            session.session_type || 'Session'
          }`}
          actions={
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Link href="/startup/sessions">
                <Button variant="ghost">Back to sessions</Button>
              </Link>
              {session.status === 'confirmed' && (
                <Button
                  variant="primary"
                  onClick={() => {
                    const dest = getSessionJoinDestination(session);
                    if ('error' in dest && dest.error) {
                      toast({ title: dest.error, variant: dest.variant });
                      return;
                    }
                    if ('internalPath' in dest && dest.internalPath) {
                      router.push(dest.internalPath);
                      return;
                    }
                    if ('externalUrl' in dest && dest.externalUrl) {
                      window.open(dest.externalUrl, '_blank', 'noopener,noreferrer');
                    }
                  }}
                >
                  <Icon name="openElsewhere" size={14} />
                  <span>Join session</span>
                </Button>
              )}
              {session.status === 'scheduled' && (
                <>
                  <Button variant="primary" onClick={() => void doConfirm()} disabled={confirming}>
                    {confirming ? 'Accepting…' : 'Accept session'}
                  </Button>
                  <Button variant="light" onClick={() => setRescheduleOpen(true)}>
                    Request change
                  </Button>
                </>
              )}
              {!isCancelled && session.status !== 'completed' && (
                <Button variant="light" onClick={() => setCancelOpen(true)}>
                  {session.status === 'scheduled' ? 'Decline' : 'Cancel'}
                </Button>
              )}
            </div>
          }
        />

        <SessionReviewWidget session={session} />

        {isCancelled && (
          <Banner>
            This session was cancelled{session.cancelled_reason ? `: ${session.cancelled_reason}` : '.'}
          </Banner>
        )}

        <div>
          <FilterChips
            options={[
              { value: 'Notes', label: 'Notes' },
              { value: 'Summary', label: 'Summary' },
            ]}
            value={tab}
            onChange={(v) => setTab(v as SessionTab)}
            ariaLabel="Session workspace tabs"
          />
        </div>

        <div className="fm-row">
          <div className="fm-col-8">
            <Card>
              <h2 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                {tab}
              </h2>
              {tab === 'Notes' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={10}
                    placeholder="Capture decisions and action items…"
                    aria-label="Session notes"
                    className="fm-input"
                    style={{ height: 'auto', paddingTop: 10, paddingBottom: 10 }}
                  />
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                    Session notes are not stored yet — the notes API lands in a later step, so these stay on this page only.
                  </p>
                  {session.action_items.length > 0 && (
                    <div
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: 'var(--bg-muted)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                        Action items from your mentor
                      </h3>
                      {session.action_items.map((item) => (
                        <div
                          key={item}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            fontSize: 12,
                            color: 'var(--text-primary)',
                          }}
                        >
                          <Icon name="done" size={14} />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : session.summary ? (
                <p
                  style={{
                    margin: 0,
                    whiteSpace: 'pre-line',
                    fontSize: 13,
                    lineHeight: 1.6,
                    color: 'var(--text-muted)',
                  }}
                >
                  {session.summary}
                </p>
              ) : (
                <EmptyState
                  icon="documents"
                  title="No summary yet"
                  description="Your mentor records the summary after the session; it will appear here."
                />
              )}
            </Card>
          </div>

          <div className="fm-col-4" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Card>
              <h2 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                Session details
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>Mentor:</strong>{' '}
                  <span style={{ color: 'var(--text-muted)' }}>{mentor?.display_name || 'Mentor'}</span>
                </div>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>Attendees:</strong>{' '}
                  <span style={{ color: 'var(--text-muted)' }}>
                    {session.attendees.map((a) => a.display_name).join(', ') || 'none yet'}
                  </span>
                </div>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>Time zone:</strong>{' '}
                  <span style={{ color: 'var(--text-muted)' }}>Asia/Kolkata</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ color: 'var(--text-primary)' }}>Status:</strong>
                  <Badge variant={isCancelled ? 'warn' : session.status === 'confirmed' ? 'soft' : 'neutral'}>
                    {((SESSION_STATUS_LABEL as Record<string, string>)[session.status]) || session.status}
                  </Badge>
                </div>
                <div
                  style={{
                    marginTop: 6,
                    padding: 12,
                    borderRadius: 10,
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: 12,
                    color: 'var(--text-muted)',
                  }}
                >
                  Recording is off unless both sides consent before starting.
                </div>
              </div>
            </Card>

            {mentorship && (
              <Card>
                <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Mentorship
                </h2>
                <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--text-muted)' }}>
                  {(MENTORSHIP_STATUS_LABEL as Record<string, string>)[mentorship.status] || mentorship.status}
                  {mentorship.cadence ? ` · ${mentorship.cadence}` : ''}
                </p>
                <Link href={`/startup/mentors/${mentorship.id}`}>
                  <Button variant="light">
                    <span>Open workspace</span>
                    <Icon name="next" size={14} />
                  </Button>
                </Link>
              </Card>
            )}
          </div>
        </div>
      </div>

      {/* Cancel / Decline Modal */}
      <Modal
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title={session.status === 'scheduled' ? 'Decline session' : 'Cancel session'}
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button variant="ghost" onClick={() => setCancelOpen(false)}>
              Keep session
            </Button>
            <Button variant="primary" onClick={() => void doCancel()}>
              {session.status === 'scheduled' ? 'Decline session' : 'Cancel session'}
            </Button>
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Your mentor is notified. A reason is required.
          </p>
          <textarea
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Why is this session being declined/cancelled?"
            aria-label="Cancellation reason"
            className="fm-input"
            style={{ height: 'auto', paddingTop: 8, paddingBottom: 8 }}
          />
          {cancelErr && <Banner>{cancelErr}</Banner>}
        </div>
      </Modal>

      {/* Reschedule Modal */}
      <Modal
        open={rescheduleOpen}
        onOpenChange={setRescheduleOpen}
        title="Request Change to Session"
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button variant="ghost" onClick={() => setRescheduleOpen(false)} disabled={savingReschedule}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void doReschedule()} disabled={savingReschedule}>
              {savingReschedule ? 'Sending request…' : 'Send change request'}
            </Button>
          </div>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Cannot make the scheduled time? Propose a new date and time. Your mentor will see the updated schedule and can accept or adjust.
          </p>
          <div>
            <label htmlFor="reschedule-date" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
              New Date (Asia/Kolkata)
            </label>
            <input
              id="reschedule-date"
              type="date"
              value={rescheduleDate}
              onChange={(e) => setRescheduleDate(e.target.value)}
              className="fm-input"
            />
          </div>
          <div>
            <label htmlFor="reschedule-time" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
              New Time
            </label>
            <input
              id="reschedule-time"
              type="time"
              value={rescheduleTime}
              onChange={(e) => setRescheduleTime(e.target.value)}
              className="fm-input"
            />
          </div>
          {rescheduleErr && <Banner>{rescheduleErr}</Banner>}
        </div>
      </Modal>
    </AppShell>
  );
}
