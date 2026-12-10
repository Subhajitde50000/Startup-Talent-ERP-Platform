'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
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
  Modal,
  PageHeader,
  StatCard,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { MentorEventDetailSkeletonContent } from './loading';

interface MentorEventDetail {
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

export default function MentorEventDetailPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<MentorEventDetailSkeletonContent />}>
        <MentorEventDetailContent />
      </Suspense>
    </ToastProvider>
  );
}

function MentorEventDetailContent() {
  const params = useParams();
  const eventId = typeof params?.eventId === 'string' ? params.eventId : undefined;
  const { toast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState('');
  const [modalBusy, setModalBusy] = useState(false);

  const [event, setEvent] = useState<MentorEventDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!eventId) return;
      setLoading(true);
      try {
        const data = (await api.events.get(eventId, signal)) as MentorEventDetail;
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

  const confirmRegistration = async () => {
    if (!event) return;
    setModalBusy(true);
    setModalError('');
    try {
      const updated = (await api.events.register(event.id)) as MentorEventDetail;
      setEvent(updated);
      toast({
        title:
          updated.my_registration === 'waitlisted'
            ? 'Event is full — you are on the waitlist.'
            : 'Registration confirmed.',
      });
      setModalOpen(false);
    } catch (err: unknown) {
      setModalError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setModalBusy(false);
    }
  };

  const cancelRegistration = async () => {
    if (!event) return;
    try {
      const updated = (await api.events.cancelRegistration(event.id)) as MentorEventDetail;
      setEvent(updated);
      toast({ title: 'Registration cancelled.' });
    } catch (err: unknown) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not cancel the registration.',
      });
    }
  };

  const badge = event ? registrationBadge(event) : null;
  const seatsLeft =
    event && event.capacity != null ? Math.max(0, event.capacity - event.attendee_count) : null;

  return (
    <AppShell role="mentor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Mentor workspace', href: '/mentor/dashboard' },
            { label: 'Investor events', href: '/mentor/events' },
            { label: event ? event.name : 'Event' },
          ]}
          title={loading ? 'Loading…' : event ? event.name : 'Event unavailable'}
          subtitle={
            event
              ? `${formatEventWhen(event.starts_at)} · ${formatLabel(event.format)}${
                  event.host?.display_name ? ` · ${event.host.display_name}` : ''
                }`
              : undefined
          }
          actions={
            <Link href="/mentor/events">
              <Button variant="light">Back to Events</Button>
            </Link>
          }
        />

        {loading ? (
          <MentorEventDetailSkeletonContent />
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
                description="Return to Investor events to browse upcoming showcases."
                actionLabel="Browse Events"
                actionHref="/mentor/events"
              />
            </Card>
          </div>
        ) : (
          <div className="fm-row">
            <div className="fm-col-8" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <Card variant="hero">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <Badge variant="warn">{accessLabel(event.access).tag}</Badge>
                    {badge && <Badge variant="soft">{badge}</Badge>}
                  </div>
                  <div style={{ fontSize: 13, opacity: 0.9 }}>
                    {event.host?.display_name || 'Community host'}
                    {event.focus ? ` · ${event.focus}` : ''}
                  </div>
                </div>
              </Card>

              <Card>
                <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  About this event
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

              <Card>
                <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Logistics
                </h2>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                  {event.location ? `Venue: ${event.location}.` : 'Online event.'}{' '}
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
                  )}{' '}
                  Code of conduct applies.
                </p>
              </Card>
            </div>

            <div className="fm-col-4">
              <Card>
                <h2 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Registration
                </h2>
                <Badge
                  variant={
                    event.status === 'scheduled' && event.bookable ? 'soft' : 'warn'
                  }
                >
                  {event.status === 'cancelled'
                    ? 'Cancelled'
                    : badge
                      ? badge
                      : event.bookable
                        ? 'Open'
                        : accessLabel(event.access).disabled || 'Closed'}
                </Badge>

                {seatsLeft != null && (
                  <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--text-primary)' }}>
                    {seatsLeft > 0 ? `${seatsLeft} seats left` : 'Full — waitlist open'}
                  </p>
                )}

                {!event.bookable && !badge && event.status === 'scheduled' && (
                  <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                    {accessLabel(event.access).hint}
                  </p>
                )}

                {!event.is_host && (
                  <div style={{ marginTop: 16 }}>
                    {badge ? (
                      <Button
                        variant="light"
                        onClick={() => void cancelRegistration()}
                        style={{ width: '100%', justifyContent: 'center' }}
                      >
                        Cancel registration
                      </Button>
                    ) : event.bookable ? (
                      <Button
                        variant="primary"
                        onClick={() => {
                          setModalError('');
                          setModalOpen(true);
                        }}
                        style={{ width: '100%', justifyContent: 'center' }}
                      >
                        {seatsLeft === 0 ? 'Join waitlist' : 'Register now'}
                      </Button>
                    ) : null}
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}
      </div>

      {/* Registration confirm modal */}
      <Modal
        open={Boolean(modalOpen && event)}
        onOpenChange={(open) => {
          if (!open) setModalOpen(false);
        }}
        title="Register for event"
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button variant="ghost" onClick={() => setModalOpen(false)} disabled={modalBusy}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={modalBusy}
              onClick={() => void confirmRegistration()}
            >
              {modalBusy ? 'Registering…' : 'Confirm registration'}
            </Button>
          </div>
        }
      >
        {event && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
            <div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{event.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {formatEventWhen(event.starts_at)} · {formatLabel(event.format)}
                {event.location ? ` · ${event.location}` : ''}
              </div>
            </div>

            {seatsLeft === 0 && (
              <Banner>
                This event is full — you will join the waitlist and be promoted automatically when a seat frees up.
              </Banner>
            )}

            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              By registering you agree to the event code of conduct. Repeated no-shows may affect priority access.
            </p>

            {modalError && <Banner>{modalError}</Banner>}
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
