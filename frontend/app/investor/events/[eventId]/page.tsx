'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { InvestorDisclaimer } from '../../investor-data';
import { api, ApiError } from '@/lib/api/client';
import {
  accessLabel,
  formatEventWhen,
  formatLabel,
  registrationBadge,
} from '@/lib/events-ui';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  PageHeader,
  StatCard,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { InvestorEventDetailSkeletonContent } from './loading';

interface InvestorEventDetail {
  id: string;
  name: string;
  description?: string | null;
  starts_at: string;
  ends_at?: string | null;
  format: string;
  focus?: string | null;
  location?: string | null;
  meeting_url?: string | null;
  capacity?: number | null;
  attendee_count: number;
  access: string;
  bookable: boolean;
  is_host?: boolean;
  status?: string;
  my_registration?: string | null;
  host?: {
    display_name?: string | null;
  } | null;
}

export default function InvestorEventDetailPage({
  params,
}: {
  params?: { eventId?: string };
}) {
  return (
    <ToastProvider>
      <Suspense fallback={<InvestorEventDetailSkeletonContent />}>
        <InvestorEventDetailContent eventId={params?.eventId} />
      </Suspense>
    </ToastProvider>
  );
}

function InvestorEventDetailContent({ eventId }: { eventId?: string }) {
  const { toast } = useToast();
  const [event, setEvent] = useState<InvestorEventDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!eventId) return;
      setLoading(true);
      try {
        const data = (await api.events.get(eventId, signal)) as InvestorEventDetail;
        setEvent(data);
        setError('');
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (err instanceof ApiError && err.status === 404) {
          setError('This event does not exist or is no longer available.');
        } else {
          setError(err instanceof ApiError ? err.message : 'Could not load the event.');
        }
      } finally {
        setLoading(false);
      }
    },
    [eventId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const register = async () => {
    if (!event) return;
    setBusy(true);
    try {
      const updated = (await api.events.register(event.id)) as InvestorEventDetail;
      setEvent(updated);
      toast({
        title:
          updated.my_registration === 'waitlisted'
            ? 'Event is full — you are on the waitlist.'
            : 'RSVP confirmed! The meeting link is now visible below.',
      });
    } catch (err: unknown) {
      toast({ title: err instanceof ApiError ? err.message : 'Registration failed.' });
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!event) return;
    setBusy(true);
    try {
      const updated = (await api.events.cancelRegistration(event.id)) as InvestorEventDetail;
      setEvent(updated);
      toast({ title: 'Registration cancelled.' });
    } catch (err: unknown) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not cancel the registration.',
      });
    } finally {
      setBusy(false);
    }
  };

  const badge = event ? registrationBadge(event) : null;
  const seatsLeft =
    event && event.capacity != null ? Math.max(0, event.capacity - event.attendee_count) : null;

  return (
    <AppShell role="investor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Investor', href: '/investor/dashboard' },
            { label: 'Deal flow' },
            { label: 'Events', href: '/investor/events' },
            { label: event ? event.name : 'Event' },
          ]}
          title={loading ? 'Loading…' : event ? event.name : 'Event unavailable'}
          subtitle={event ? `${formatEventWhen(event.starts_at)} · ${formatLabel(event.format)}` : undefined}
          actions={
            <Link href="/investor/events">
              <Button variant="light">Back to Events</Button>
            </Link>
          }
        />

        {loading ? (
          <InvestorEventDetailSkeletonContent />
        ) : error || !event ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Banner
              action={
                <Button variant="sm" onClick={() => void load()}>
                  Retry
                </Button>
              }
            >
              {error || 'Event could not be loaded.'}
            </Banner>
            <Card>
              <EmptyState
                icon="events"
                title="Event unavailable"
                description="Return to the Investor Events directory to browse upcoming showcases."
                actionLabel="Browse Events"
                actionHref="/investor/events"
              />
            </Card>
          </div>
        ) : (
          <>
            {/* Hero Banner */}
            <Card variant="hero">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <Badge variant="warn">{accessLabel(event.access).tag}</Badge>
                  {badge && <Badge variant="soft">{badge}</Badge>}
                </div>
                <div style={{ fontSize: 13, opacity: 0.9 }}>
                  {event.host?.display_name || 'Community host'}
                  {event.focus ? ` · ${event.focus}` : ''}
                </div>
              </div>
            </Card>

            {/* 2-Column Bento Content */}
            <div className="fm-row">
              <div className="fm-col-8" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <Card>
                  <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                    About the event
                  </h2>
                  <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: 'var(--text-primary)' }}>
                    {event.description || 'The host has not added a description yet.'}
                  </p>
                  <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                    {event.focus ? `Focus: ${event.focus} · ` : ''}
                    Format: {formatLabel(event.format)}
                    {event.ends_at ? ` · Ends ${formatEventWhen(event.ends_at)}` : ''}
                  </p>
                </Card>

                <div className="fm-row">
                  <div className="fm-col-6">
                    <StatCard
                      label="Registered"
                      value={event.attendee_count}
                      icon="team"
                      hint="Confirmed attendees"
                    />
                  </div>
                  <div className="fm-col-6">
                    <StatCard
                      label="Capacity"
                      value={event.capacity != null ? event.capacity : '—'}
                      icon="events"
                      hint={event.capacity != null ? 'Total seats' : 'No capacity limit'}
                    />
                  </div>
                </div>
              </div>

              <div className="fm-col-4" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <Card>
                  <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Registration status
                  </h2>

                  <dl style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingBottom: 10,
                        borderBottom: '1px solid var(--border-subtle)',
                      }}
                    >
                      <dt style={{ color: 'var(--text-muted)' }}>Access tier</dt>
                      <dd style={{ margin: 0, fontWeight: 600, color: 'var(--text-primary)' }}>
                        {accessLabel(event.access).tag}
                      </dd>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingBottom: 10,
                        borderBottom: '1px solid var(--border-subtle)',
                      }}
                    >
                      <dt style={{ color: 'var(--text-muted)' }}>Seats left</dt>
                      <dd style={{ margin: 0, fontWeight: 600, color: 'var(--text-primary)' }}>
                        {seatsLeft != null ? seatsLeft : 'Unlimited'}
                      </dd>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <dt style={{ color: 'var(--text-muted)' }}>Your status</dt>
                      <dd style={{ margin: 0 }}>
                        <Badge variant={badge ? 'soft' : 'neutral'}>{badge || 'Not registered'}</Badge>
                      </dd>
                    </div>
                  </dl>

                  {!event.is_host && (
                    <div style={{ marginTop: 16 }}>
                      {badge ? (
                        <Button
                          variant="light"
                          disabled={busy}
                          onClick={() => void cancel()}
                          style={{ width: '100%', justifyContent: 'center' }}
                        >
                          {busy ? 'Working…' : 'Cancel registration'}
                        </Button>
                      ) : event.bookable ? (
                        <Button
                          variant="primary"
                          disabled={busy}
                          onClick={() => void register()}
                          style={{ width: '100%', justifyContent: 'center' }}
                        >
                          {busy ? 'Working…' : seatsLeft === 0 ? 'Join waitlist' : 'Confirm RSVP'}
                        </Button>
                      ) : (
                        <p
                          style={{
                            margin: 0,
                            padding: '10px 12px',
                            borderRadius: 10,
                            background: 'var(--bg-muted)',
                            fontSize: 12,
                            color: 'var(--text-muted)',
                          }}
                        >
                          {event.status === 'cancelled'
                            ? 'This event was cancelled.'
                            : accessLabel(event.access).hint || 'Registration is not open.'}
                        </p>
                      )}
                    </div>
                  )}
                </Card>

                <Card>
                  <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Host &amp; logistics
                  </h2>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                    {event.location ? (
                      <>
                        Venue: {event.location}.
                        <br />
                      </>
                    ) : (
                      <>
                        Online event.
                        <br />
                      </>
                    )}
                    {event.meeting_url ? (
                      <>
                        Meeting link:{' '}
                        <a
                          href={event.meeting_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ fontWeight: 700, color: 'var(--text-primary)' }}
                        >
                          join here
                        </a>
                        .
                      </>
                    ) : (
                      'The meeting link is shared with registered attendees.'
                    )}
                  </p>
                </Card>
              </div>
            </div>
          </>
        )}

        <InvestorDisclaimer onLearnMore={() => toast({ title: 'Platform disclaimer opened.' })} />
      </div>
    </AppShell>
  );
}
