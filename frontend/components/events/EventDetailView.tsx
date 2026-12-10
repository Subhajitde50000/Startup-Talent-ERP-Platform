'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  api,
  ApiError,
  browserStorageUrl,
  type EventRead,
  type EventRegistrationRead,
} from '@/lib/api/client';
import {
  accessLabel,
  formatEventWhen,
  formatLabel,
  registrationBadge,
} from '@/lib/events-ui';
import { EventHostDrawer } from '@/components/events/EventHostDrawer';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  PageHeader,
  SkeletonCard,
  SkeletonRow,
  StatCard,
  useToast,
  type FormaRole,
} from '@/components/ui/index';

export interface EventDetailViewProps {
  role: FormaRole;
  basePath: string;
  breadcrumbs: Array<{ label: string; href?: string }>;
  eventId?: string;
  allowHosting?: boolean;
  footer?: React.ReactNode;
}

export function EventDetailView({
  role,
  basePath,
  breadcrumbs,
  eventId,
  allowHosting = false,
  footer,
}: EventDetailViewProps) {
  const { toast } = useToast();
  const [event, setEvent] = useState<EventRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [hostDrawerOpen, setHostDrawerOpen] = useState(false);
  const [roster, setRoster] = useState<EventRegistrationRead[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState('');
  const [attendanceBusyId, setAttendanceBusyId] = useState<string | null>(null);

  const loadRoster = useCallback(async (id: string, signal?: AbortSignal) => {
    setRosterLoading(true);
    setRosterError('');
    try {
      const page = await api.events.registrations(id, { limit: 100 }, signal);
      setRoster(page.items);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setRosterError(err instanceof ApiError ? err.message : 'Could not load attendee roster.');
    } finally {
      setRosterLoading(false);
    }
  }, []);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!eventId) return;
      setLoading(true);
      try {
        const data = await api.events.get(eventId, signal);
        setEvent(data);
        setError('');
        if (allowHosting && data.is_host) {
          void loadRoster(data.id, signal);
        }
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
    [eventId, allowHosting, loadRoster]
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
      const updated = await api.events.register(event.id);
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
      const updated = await api.events.cancelRegistration(event.id);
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

  const publishEvent = async () => {
    if (!event) return;
    setBusy(true);
    try {
      const updated = await api.events.publish(event.id);
      setEvent(updated);
      toast({ title: 'Event published!' });
    } catch (err: unknown) {
      toast({ title: err instanceof ApiError ? err.message : 'Could not publish event.' });
    } finally {
      setBusy(false);
    }
  };

  const cancelHostedEvent = async () => {
    if (!event) return;
    setBusy(true);
    try {
      const updated = await api.events.cancel(event.id);
      setEvent(updated);
      toast({ title: 'Event cancelled.' });
    } catch (err: unknown) {
      toast({ title: err instanceof ApiError ? err.message : 'Could not cancel event.' });
    } finally {
      setBusy(false);
    }
  };

  const markAttendance = async (regId: string, status: 'attended' | 'no_show') => {
    if (!event) return;
    setAttendanceBusyId(regId);
    try {
      const updated = await api.events.setAttendance(event.id, regId, { status });
      setRoster((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      toast({ title: status === 'attended' ? 'Marked as attended.' : 'Marked as no-show.' });
    } catch (err: unknown) {
      toast({ title: err instanceof ApiError ? err.message : 'Could not update attendance.' });
    } finally {
      setAttendanceBusyId(null);
    }
  };

  const badge = event ? registrationBadge(event) : null;
  const hasStarted = event ? new Date(event.starts_at).getTime() <= Date.now() : false;
  const seatsLeft =
    event && event.capacity != null ? Math.max(0, event.capacity - event.attendee_count) : null;

  return (
    <AppShell role={role}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[...breadcrumbs, { label: event ? event.name : 'Event' }]}
          title={loading ? 'Loading…' : event ? event.name : 'Event unavailable'}
          subtitle={event ? `${formatEventWhen(event.starts_at)} · ${formatLabel(event.format)}` : undefined}
          actions={
            <Link href={basePath}>
              <Button variant="light">Back to Events</Button>
            </Link>
          }
        />

        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <SkeletonCard />
            <Card>
              <SkeletonRow />
            </Card>
          </div>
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
                description="Return to the Events directory to browse upcoming showcases."
                actionLabel="Browse Events"
                actionHref={basePath}
              />
            </Card>
          </div>
        ) : (
          <>
            {event.banner_url && (
              <div
                style={{
                  borderRadius: 20,
                  overflow: 'hidden',
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--fm-surface)',
                }}
              >
                <img
                  src={browserStorageUrl(event.banner_url)}
                  alt={`${event.name} banner`}
                  style={{ width: '100%', maxHeight: 280, objectFit: 'cover', display: 'block' }}
                />
              </div>
            )}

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

                  {allowHosting && event.is_host && (
                    <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {(event.status === 'draft' || event.status === 'scheduled') && (
                        <Button
                          variant="light"
                          disabled={busy}
                          onClick={() => setHostDrawerOpen(true)}
                          style={{ width: '100%', justifyContent: 'center' }}
                        >
                          Edit event
                        </Button>
                      )}
                      {event.status === 'draft' && (
                        <Button
                          variant="primary"
                          disabled={busy}
                          onClick={() => void publishEvent()}
                          style={{ width: '100%', justifyContent: 'center' }}
                        >
                          {busy ? 'Working…' : 'Publish event'}
                        </Button>
                      )}
                      {event.status === 'scheduled' && (
                        <Button
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void cancelHostedEvent()}
                          style={{ width: '100%', justifyContent: 'center' }}
                        >
                          {busy ? 'Working…' : 'Cancel event'}
                        </Button>
                      )}
                    </div>
                  )}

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

            {allowHosting && event.is_host && (
              <Card>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Attendee &amp; waitlist roster
                  </h2>
                  <Badge variant="neutral">{roster.length} total</Badge>
                </div>
                {rosterLoading ? (
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>Loading registrations…</p>
                ) : rosterError ? (
                  <Banner>{rosterError}</Banner>
                ) : roster.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                    No registrations yet. Once published, attendees will appear here.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {roster.map((r) => {
                      const canMark =
                        hasStarted &&
                        event.status !== 'cancelled' &&
                        r.status !== 'waitlisted';
                      return (
                        <div
                          key={r.id}
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            padding: '10px 12px',
                            borderRadius: 10,
                            background: 'var(--bg-muted)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                              {r.user?.display_name || 'Member'}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              Status: {r.status}
                            </div>
                          </div>
                          {canMark ? (
                            <div style={{ display: 'flex', gap: 6 }}>
                              <Button
                                variant="sm"
                                disabled={attendanceBusyId === r.id || r.status === 'attended'}
                                onClick={() => void markAttendance(r.id, 'attended')}
                              >
                                Attended
                              </Button>
                              <Button
                                variant="sm"
                                disabled={attendanceBusyId === r.id || r.status === 'no_show'}
                                onClick={() => void markAttendance(r.id, 'no_show')}
                              >
                                No-show
                              </Button>
                            </div>
                          ) : (
                            <Badge variant={r.status === 'waitlisted' ? 'warn' : 'soft'}>{r.status}</Badge>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}
          </>
        )}

        {footer}
      </div>

      {allowHosting && event && (
        <EventHostDrawer
          open={hostDrawerOpen}
          onOpenChange={setHostDrawerOpen}
          editing={event}
          onSaved={(updated, published) => {
            setEvent(updated);
            toast({ title: published ? 'Event published!' : 'Event updated.' });
          }}
        />
      )}
    </AppShell>
  );
}
