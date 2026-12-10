'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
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
  FilterChips,
  Icon,
  Modal,
  PageHeader,
  SkeletonRow,
  StatCard,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { MentorEventsSkeletonContent } from './loading';

type EventTab = 'Upcoming' | 'My registrations' | 'Past';

interface MentorEventItem {
  id: string;
  name: string;
  description?: string | null;
  starts_at: string;
  format: string;
  focus?: string | null;
  location?: string | null;
  capacity?: number | null;
  attendee_count: number;
  access: string;
  bookable: boolean;
  my_registration?: string | null;
  host?: {
    display_name?: string | null;
  } | null;
}

interface EventRegistration {
  id: string;
  status: string;
  event: MentorEventItem;
}

export default function MentorEventsPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<MentorEventsSkeletonContent />}>
        <MentorEventsContent />
      </Suspense>
    </ToastProvider>
  );
}

function MentorEventsContent() {
  const { toast } = useToast();
  const [eventTab, setEventTab] = useState<EventTab>('Upcoming');
  const [modalEvent, setModalEvent] = useState<MentorEventItem | null>(null);
  const [retainedModalEvent, setRetainedModalEvent] = useState<MentorEventItem | null>(null);
  const [modalError, setModalError] = useState('');
  const [modalBusy, setModalBusy] = useState(false);

  const [events, setEvents] = useState<MentorEventItem[]>([]);
  const [eventsCursor, setEventsCursor] = useState<string | null>(null);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState('');

  const [regs, setRegs] = useState<EventRegistration[]>([]);
  const [regsLoading, setRegsLoading] = useState(true);
  const [regsError, setRegsError] = useState('');
  const [cancelBusy, setCancelBusy] = useState<string | null>(null);

  useEffect(() => {
    if (modalEvent) setRetainedModalEvent(modalEvent);
  }, [modalEvent]);

  const loadEvents = useCallback(async (cursor?: string | null, signal?: AbortSignal) => {
    try {
      const page = (await api.events.list({ limit: 10, cursor: cursor || undefined }, signal)) as {
        items: MentorEventItem[];
        has_more?: boolean;
        next_cursor?: string | null;
      };
      setEvents((prev) => (cursor ? [...prev, ...page.items] : page.items));
      setEventsCursor(page.has_more ? page.next_cursor ?? null : null);
      setEventsError('');
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setEventsError(err instanceof ApiError ? err.message : 'Could not load events.');
    } finally {
      setEventsLoading(false);
    }
  }, []);

  const loadRegs = useCallback(async (signal?: AbortSignal) => {
    try {
      const page = (await api.events.myRegistrations({ limit: 50 }, signal)) as {
        items: EventRegistration[];
      };
      setRegs(page.items);
      setRegsError('');
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setRegsError(err instanceof ApiError ? err.message : 'Could not load registrations.');
    } finally {
      setRegsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadEvents(null, controller.signal);
    void loadRegs(controller.signal);
    return () => controller.abort();
  }, [loadEvents, loadRegs]);

  const applyUpdated = (updated: MentorEventItem) => {
    setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    setRegsLoading(true);
    void loadRegs();
  };

  const confirmRegistration = async () => {
    if (!modalEvent) return;
    setModalBusy(true);
    setModalError('');
    try {
      const updated = (await api.events.register(modalEvent.id)) as MentorEventItem;
      applyUpdated(updated);
      toast({
        title:
          updated.my_registration === 'waitlisted'
            ? 'Event is full — you are on the waitlist.'
            : 'Registration confirmed. Event added to My registrations.',
      });
      setModalEvent(null);
    } catch (err: unknown) {
      setModalError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setModalBusy(false);
    }
  };

  const cancelRegistration = async (eventId: string, eventName: string) => {
    setCancelBusy(eventId);
    try {
      const updated = (await api.events.cancelRegistration(eventId)) as MentorEventItem;
      setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      setRegs((prev) =>
        prev.map((r) => (r.event.id === eventId ? { ...r, status: 'cancelled', event: updated } : r))
      );
      toast({ title: `Cancelled registration for ${eventName}.` });
    } catch (err: unknown) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not cancel the registration.',
      });
    } finally {
      setCancelBusy(null);
    }
  };

  const now = Date.now();
  const activeRegs = regs.filter(
    (r) => ['registered', 'waitlisted'].includes(r.status) && new Date(r.event.starts_at).getTime() >= now
  );
  const pastRegs = regs.filter(
    (r) => r.status !== 'cancelled' && new Date(r.event.starts_at).getTime() < now
  );

  const featured = events[0];
  const rest = events.slice(1);

  const registerAction = (e: MentorEventItem) => {
    const badge = registrationBadge(e);
    if (badge) {
      return <Badge variant="soft">{badge}</Badge>;
    }
    if (!e.bookable) {
      return (
        <span title={accessLabel(e.access).hint}>
          <Badge variant="neutral">{accessLabel(e.access).disabled}</Badge>
        </span>
      );
    }
    return (
      <Button
        variant="primary"
        onClick={() => {
          setModalError('');
          setModalEvent(e);
        }}
      >
        Register
      </Button>
    );
  };

  const displayModalEvent = modalEvent ?? retainedModalEvent;

  return (
    <AppShell role="mentor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Mentor workspace', href: '/mentor/dashboard' },
            { label: 'Investor events' },
          ]}
          title="Investor events"
          subtitle="Priority access to events where founders meet investors."
        />

        {/* KPI Summary */}
        <div className="fm-row">
          <div className="fm-col-4">
            <StatCard
              label="Upcoming Events"
              value={eventsLoading && events.length === 0 ? '—' : events.length}
              icon="events"
              hint="Priority showcases"
            />
          </div>
          <div className="fm-col-4">
            <StatCard
              label="My Registrations"
              value={regsLoading ? '—' : activeRegs.length}
              icon="calendar"
              hint="Confirmed or waitlisted"
            />
          </div>
          <div className="fm-col-4">
            <StatCard
              label="Past Showcases"
              value={regsLoading ? '—' : pastRegs.length}
              icon="done"
              hint="Completed sessions"
            />
          </div>
        </div>

        {/* Sub Navigation Tabs */}
        <div>
          <FilterChips
            options={[
              { value: 'Upcoming', label: 'Upcoming' },
              {
                value: 'My registrations',
                label: 'My registrations',
                count: activeRegs.length > 0 ? activeRegs.length : undefined,
              },
              { value: 'Past', label: 'Past' },
            ]}
            value={eventTab}
            onChange={(v) => setEventTab(v as EventTab)}
            ariaLabel="Mentor event tabs"
          />
        </div>

        {eventTab === 'Upcoming' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {eventsLoading ? (
              <div className="fm-row">
                {[1, 2].map((i) => (
                  <div key={i} className="fm-col-6">
                    <Card>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <SkeletonRow />
                        <SkeletonRow />
                      </div>
                    </Card>
                  </div>
                ))}
              </div>
            ) : eventsError ? (
              <Banner
                action={
                  <Button variant="sm" onClick={() => void loadEvents(null)}>
                    Retry
                  </Button>
                }
              >
                {eventsError}
              </Banner>
            ) : !featured ? (
              <Card>
                <EmptyState
                  icon="events"
                  title="No upcoming events right now"
                  description="Check back soon for upcoming founder & investor showcases."
                />
              </Card>
            ) : (
              <>
                {/* Featured Event */}
                <Card variant="hero">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      <Badge variant="warn">{accessLabel(featured.access).tag}</Badge>
                      <Badge variant="neutral">Featured event</Badge>
                    </div>
                    <h2 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{featured.name}</h2>
                    <div style={{ fontSize: 13, opacity: 0.9 }}>
                      {formatEventWhen(featured.starts_at)} · {formatLabel(featured.format)} ·{' '}
                      {featured.host?.display_name || 'Community host'}
                      {featured.focus ? ` · ${featured.focus}` : ''}
                    </div>
                    {featured.description && (
                      <p style={{ margin: 0, fontSize: 13, opacity: 0.92, lineHeight: 1.55 }}>
                        {featured.description}
                      </p>
                    )}
                    {featured.capacity != null && (
                      <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.9 }}>
                        {Math.max(0, featured.capacity - featured.attendee_count)} of {featured.capacity} seats left
                      </div>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 }}>
                      <Link href={`/mentor/events/${featured.id}`}>
                        <Button variant="light">
                          <span>View event</span>
                          <Icon name="next" size={14} />
                        </Button>
                      </Link>
                      {registerAction(featured)}
                    </div>
                  </div>
                </Card>

                {/* Remaining Events Grid */}
                {rest.length > 0 && (
                  <div className="fm-row">
                    {rest.map((e) => (
                      <div key={e.id} className="fm-col-6">
                        <Card style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <div style={{ flex: 1 }}>
                            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                              {e.name}
                            </h2>
                            <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                              {formatEventWhen(e.starts_at)} · {formatLabel(e.format)}
                            </p>
                            <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                              {e.host?.display_name || 'Community host'}
                              {e.focus ? ` · ${e.focus}` : ''}
                            </p>
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              paddingTop: 12,
                              borderTop: '1px solid var(--border-subtle)',
                            }}
                          >
                            <Badge variant="warn">{accessLabel(e.access).tag}</Badge>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <Link href={`/mentor/events/${e.id}`}>
                                <Button variant="light">View</Button>
                              </Link>
                              {registerAction(e)}
                            </div>
                          </div>
                        </Card>
                      </div>
                    ))}
                  </div>
                )}

                {eventsCursor && (
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <Button variant="light" onClick={() => void loadEvents(eventsCursor)}>
                      Load more events
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {eventTab === 'My registrations' && (
          <Card>
            <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
              Your registrations
            </h2>
            {regsLoading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SkeletonRow />
                <SkeletonRow />
              </div>
            ) : regsError ? (
              <Banner
                action={
                  <Button variant="sm" onClick={() => void loadRegs()}>
                    Retry
                  </Button>
                }
              >
                {regsError}
              </Banner>
            ) : activeRegs.length === 0 ? (
              <EmptyState
                icon="calendar"
                title="No registrations yet"
                description="Browse upcoming events to reserve your priority mentor seat."
                actionLabel="Browse Upcoming"
                onAction={() => setEventTab('Upcoming')}
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {activeRegs.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: 'var(--bg-muted)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <Icon name="calendar" size={16} />
                      <Link
                        href={`/mentor/events/${r.event.id}`}
                        style={{ fontWeight: 700, color: 'var(--text-primary)' }}
                      >
                        {r.event.name}
                      </Link>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                      <span style={{ color: 'var(--text-muted)' }}>{formatEventWhen(r.event.starts_at)}</span>
                      <Badge variant={r.status === 'waitlisted' ? 'warn' : 'soft'}>
                        {r.status === 'waitlisted' ? 'Waitlisted' : 'Registered'}
                      </Badge>
                      <Button
                        variant="sm"
                        disabled={cancelBusy === r.event.id}
                        onClick={() => void cancelRegistration(r.event.id, r.event.name)}
                      >
                        {cancelBusy === r.event.id ? 'Cancelling…' : 'Cancel'}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {eventTab === 'Past' && (
          <Card>
            <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
              Past
            </h2>
            {regsLoading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SkeletonRow />
                <SkeletonRow />
              </div>
            ) : regsError ? (
              <Banner
                action={
                  <Button variant="sm" onClick={() => void loadRegs()}>
                    Retry
                  </Button>
                }
              >
                {regsError}
              </Banner>
            ) : pastRegs.length === 0 ? (
              <EmptyState
                icon="events"
                title="No past events yet"
                description="Events you attended will appear here once they are over."
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {pastRegs.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '12px 14px',
                      borderRadius: 12,
                      background: 'var(--bg-muted)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Icon name="calendar" size={16} />
                      <strong style={{ color: 'var(--text-primary)' }}>{r.event.name}</strong>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ color: 'var(--text-muted)' }}>{formatEventWhen(r.event.starts_at)}</span>
                      <Badge variant={r.status === 'attended' ? 'soft' : 'neutral'}>
                        {r.status === 'attended'
                          ? 'Attended'
                          : r.status === 'no_show'
                            ? 'Missed'
                            : 'Registered'}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>

      {/* Registration confirm modal */}
      <Modal
        open={Boolean(modalEvent)}
        onOpenChange={(open) => {
          if (!open) setModalEvent(null);
        }}
        title="Register for event"
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button variant="ghost" onClick={() => setModalEvent(null)} disabled={modalBusy}>
              Cancel
            </Button>
            <Button variant="primary" disabled={modalBusy} onClick={() => void confirmRegistration()}>
              {modalBusy ? 'Registering…' : 'Confirm registration'}
            </Button>
          </div>
        }
      >
        {displayModalEvent && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
            <div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{displayModalEvent.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {formatEventWhen(displayModalEvent.starts_at)} · {formatLabel(displayModalEvent.format)}
                {displayModalEvent.location ? ` · ${displayModalEvent.location}` : ''}
              </div>
            </div>

            {displayModalEvent.capacity != null &&
              displayModalEvent.capacity - displayModalEvent.attendee_count <= 0 && (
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
