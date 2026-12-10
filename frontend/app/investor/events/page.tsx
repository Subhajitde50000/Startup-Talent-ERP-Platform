'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { InvestorDisclaimer } from '../investor-data';
import { api, ApiError, type EventRead } from '@/lib/api/client';
import { EventHostDrawer } from '@/components/events/EventHostDrawer';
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
import { InvestorEventsSkeletonContent } from './loading';

type EventTab = 'Upcoming' | 'Hosting' | 'My registrations' | 'Past';
type InvestorEventItem = EventRead;

interface EventRegistration {
  id: string;
  status: string;
  event: InvestorEventItem;
}

const FORMAT_FILTERS: Array<{ value: string; label: string; apiValue?: string }> = [
  { value: 'All formats', label: 'All formats', apiValue: undefined },
  { value: 'Hybrid', label: 'Hybrid', apiValue: 'hybrid' },
  { value: 'Online', label: 'Online', apiValue: 'virtual' },
  { value: 'In person', label: 'In person', apiValue: 'in_person' },
];

export default function InvestorEventsPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<InvestorEventsSkeletonContent />}>
        <InvestorEventsContent />
      </Suspense>
    </ToastProvider>
  );
}

function InvestorEventsContent() {
  const { toast } = useToast();
  const [eventTab, setEventTab] = useState<EventTab>('Upcoming');
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState('All formats');
  const [focus, setFocus] = useState('');

  const [events, setEvents] = useState<InvestorEventItem[]>([]);
  const [eventsCursor, setEventsCursor] = useState<string | null>(null);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState('');

  const [regs, setRegs] = useState<EventRegistration[]>([]);
  const [regsLoading, setRegsLoading] = useState(true);
  const [regsError, setRegsError] = useState('');

  const [hosted, setHosted] = useState<InvestorEventItem[]>([]);
  const [hostedLoading, setHostedLoading] = useState(true);
  const [hostedError, setHostedError] = useState('');
  const [hostDrawerOpen, setHostDrawerOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<InvestorEventItem | null>(null);
  const [hostActionId, setHostActionId] = useState<string | null>(null);

  const [modalEvent, setModalEvent] = useState<InvestorEventItem | null>(null);
  const [retainedModalEvent, setRetainedModalEvent] = useState<InvestorEventItem | null>(null);
  const [modalError, setModalError] = useState('');
  const [modalBusy, setModalBusy] = useState(false);

  useEffect(() => {
    if (modalEvent) setRetainedModalEvent(modalEvent);
  }, [modalEvent]);

  const loadEvents = useCallback(
    async (cursor?: string | null, signal?: AbortSignal) => {
      const formatValue = FORMAT_FILTERS.find((f) => f.value === format)?.apiValue as
        | 'hybrid'
        | 'virtual'
        | 'in_person'
        | undefined;
      try {
        const page = (await api.events.list(
          {
            limit: 10,
            cursor: cursor || undefined,
            q: query.trim() || undefined,
            focus: focus.trim() || undefined,
            format: formatValue,
          },
          signal
        )) as {
          items: InvestorEventItem[];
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
    },
    [format, query, focus]
  );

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
    setEventsLoading(true);
    const t = setTimeout(() => {
      void loadEvents(null, controller.signal);
    }, 250);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [loadEvents]);

  const loadHosted = useCallback(async (signal?: AbortSignal) => {
    try {
      const page = await api.events.list({ mine: 'hosting', limit: 50 }, signal);
      setHosted(page.items);
      setHostedError('');
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setHostedError(err instanceof ApiError ? err.message : 'Could not load hosted events.');
    } finally {
      setHostedLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadRegs(controller.signal);
    void loadHosted(controller.signal);
    return () => controller.abort();
  }, [loadRegs, loadHosted]);

  const now = Date.now();
  const activeRegs = regs.filter(
    (r) => ['registered', 'waitlisted'].includes(r.status) && new Date(r.event.starts_at).getTime() >= now
  );
  const pastRegs = regs.filter(
    (r) => r.status !== 'cancelled' && new Date(r.event.starts_at).getTime() < now
  );

  const confirmRegistration = async () => {
    if (!modalEvent) return;
    setModalBusy(true);
    setModalError('');
    try {
      const updated = (await api.events.register(modalEvent.id)) as InvestorEventItem;
      setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      setRegsLoading(true);
      void loadRegs();
      toast({
        title:
          updated.my_registration === 'waitlisted'
            ? 'Event is full — you are on the waitlist.'
            : `Seat confirmed for ${updated.name}.`,
      });
      setModalEvent(null);
    } catch (err: unknown) {
      setModalError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setModalBusy(false);
    }
  };

  const cancelRegistration = async (eventId: string, eventName: string) => {
    try {
      const updated = (await api.events.cancelRegistration(eventId)) as InvestorEventItem;
      setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      setRegs((prev) =>
        prev.map((r) => (r.event.id === eventId ? { ...r, status: 'cancelled', event: updated } : r))
      );
      toast({ title: `Cancelled registration for ${eventName}.` });
    } catch (err: unknown) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not cancel the registration.',
      });
    }
  };

  const publishHosted = async (eventId: string) => {
    setHostActionId(eventId);
    try {
      const pub = await api.events.publish(eventId);
      setHosted((prev) => prev.map((e) => (e.id === pub.id ? pub : e)));
      void loadEvents(null);
      toast({ title: `"${pub.name}" is now live.` });
    } catch (err: unknown) {
      toast({ title: err instanceof ApiError ? err.message : 'Could not publish event.' });
    } finally {
      setHostActionId(null);
    }
  };

  const cancelHosted = async (eventId: string) => {
    setHostActionId(eventId);
    try {
      const cancelled = await api.events.cancel(eventId);
      setHosted((prev) => prev.map((e) => (e.id === cancelled.id ? cancelled : e)));
      void loadEvents(null);
      toast({ title: `"${cancelled.name}" cancelled.` });
    } catch (err: unknown) {
      toast({ title: err instanceof ApiError ? err.message : 'Could not cancel event.' });
    } finally {
      setHostActionId(null);
    }
  };

  const registerControl = (e: InvestorEventItem) => {
    if (e.is_host) {
      return <Badge variant="soft">Hosting</Badge>;
    }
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
    <AppShell role="investor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Investor', href: '/investor/dashboard' },
            { label: 'Deal flow' },
            { label: 'Events' },
          ]}
          title="Investor events & demo days"
          subtitle="Connect directly with curated founder cohorts and co-investors at exclusive showcases."
          actions={
            <Button
              variant="primary"
              onClick={() => {
                setEditingEvent(null);
                setHostDrawerOpen(true);
              }}
            >
              <Icon name="add" size={16} />
              <span>Host an Event</span>
            </Button>
          }
        />

        {/* KPI Summary */}
        <div className="fm-row">
          <div className="fm-col-4">
            <StatCard
              label="Upcoming Events"
              value={eventsLoading && events.length === 0 ? '—' : events.length}
              icon="events"
              hint={eventsCursor ? 'More available' : 'Current directory'}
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
                value: 'Hosting',
                label: 'Hosting',
                count: hosted.length > 0 ? hosted.length : undefined,
              },
              {
                value: 'My registrations',
                label: 'My registrations',
                count: activeRegs.length > 0 ? activeRegs.length : undefined,
              },
              { value: 'Past', label: 'Past' },
            ]}
            value={eventTab}
            onChange={(v) => setEventTab(v as EventTab)}
            ariaLabel="Investor event tabs"
          />
        </div>

        {eventTab === 'Upcoming' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Filter Bar */}
            <Card>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="fm-row">
                  <div className="fm-col-6">
                    <div style={{ position: 'relative' }}>
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search event names…"
                        aria-label="Search event names"
                        className="fm-input"
                        style={{ paddingLeft: 36 }}
                      />
                      <span
                        style={{
                          position: 'absolute',
                          left: 12,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: 'var(--text-muted)',
                          pointerEvents: 'none',
                          display: 'inline-flex',
                        }}
                      >
                        <Icon name="search" size={16} />
                      </span>
                    </div>
                  </div>
                  <div className="fm-col-6">
                    <input
                      value={focus}
                      onChange={(e) => setFocus(e.target.value)}
                      placeholder="Focus (e.g. Fintech)"
                      aria-label="Filter by focus sector"
                      className="fm-input"
                    />
                  </div>
                </div>

                <FilterChips
                  options={FORMAT_FILTERS.map((f) => ({ value: f.value, label: f.label }))}
                  value={format}
                  onChange={setFormat}
                  ariaLabel="Filter by event format"
                />
              </div>
            </Card>

            {eventsLoading ? (
              <div className="fm-row">
                {[1, 2, 3, 4].map((i) => (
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
            ) : events.length === 0 ? (
              <Card>
                <EmptyState
                  icon="events"
                  title="No upcoming events match your filters"
                  description="Clear your search or format filters to browse all upcoming showcases."
                  actionLabel={query || focus || format !== 'All formats' ? 'Reset filters' : undefined}
                  onAction={
                    query || focus || format !== 'All formats'
                      ? () => {
                          setQuery('');
                          setFocus('');
                          setFormat('All formats');
                        }
                      : undefined
                  }
                />
              </Card>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="fm-row">
                  {events.map((e) => (
                    <div key={e.id} className="fm-col-6">
                      <Card style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div style={{ flex: 1 }}>
                          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                            {e.name}
                          </h2>
                          <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                            {formatEventWhen(e.starts_at)} · {formatLabel(e.format)}
                          </p>
                          <p style={{ margin: '6px 0 0', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
                            {e.host?.display_name || 'Community host'}
                            {e.focus ? ` · ${e.focus}` : ''}
                          </p>
                          {e.capacity != null && (
                            <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                              {Math.max(0, e.capacity - e.attendee_count)} of {e.capacity} seats left
                            </p>
                          )}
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
                            <Link href={`/investor/events/${e.id}`}>
                              <Button variant="light">
                                <span>View</span>
                                <Icon name="next" size={14} />
                              </Button>
                            </Link>
                            {registerControl(e)}
                          </div>
                        </div>
                      </Card>
                    </div>
                  ))}
                </div>

                {eventsCursor && (
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <Button variant="light" onClick={() => void loadEvents(eventsCursor)}>
                      Load more events
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {eventTab === 'Hosting' && (
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                Events you host
              </h2>
              <Button
                variant="sm"
                onClick={() => {
                  setEditingEvent(null);
                  setHostDrawerOpen(true);
                }}
              >
                New event
              </Button>
            </div>
            {hostedLoading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SkeletonRow />
                <SkeletonRow />
              </div>
            ) : hostedError ? (
              <Banner
                action={
                  <Button variant="sm" onClick={() => void loadHosted()}>
                    Retry
                  </Button>
                }
              >
                {hostedError}
              </Banner>
            ) : hosted.length === 0 ? (
              <EmptyState
                icon="events"
                title="No hosted events yet"
                description="Verified investors and mentors can create demo days, roundtables, and office hours."
                actionLabel="Host an Event"
                onAction={() => {
                  setEditingEvent(null);
                  setHostDrawerOpen(true);
                }}
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {hosted.map((e) => (
                  <div
                    key={e.id}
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
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <Link
                          href={`/investor/events/${e.id}`}
                          style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}
                        >
                          {e.name}
                        </Link>
                        <Badge variant={e.status === 'scheduled' ? 'soft' : e.status === 'cancelled' ? 'warn' : 'neutral'}>
                          {e.status}
                        </Badge>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {formatEventWhen(e.starts_at)} · {formatLabel(e.format)} · {e.attendee_count}
                        {e.capacity != null ? `/${e.capacity}` : ''} registered
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Link href={`/investor/events/${e.id}`}>
                        <Button variant="sm">Manage</Button>
                      </Link>
                      {(e.status === 'draft' || e.status === 'scheduled') && (
                        <Button
                          variant="sm"
                          disabled={hostActionId === e.id}
                          onClick={() => {
                            setEditingEvent(e);
                            setHostDrawerOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                      )}
                      {e.status === 'draft' && (
                        <Button
                          variant="primary"
                          disabled={hostActionId === e.id}
                          onClick={() => void publishHosted(e.id)}
                        >
                          {hostActionId === e.id ? 'Publishing…' : 'Publish'}
                        </Button>
                      )}
                      {e.status === 'scheduled' && (
                        <Button
                          variant="light"
                          disabled={hostActionId === e.id}
                          onClick={() => void cancelHosted(e.id)}
                        >
                          Cancel event
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {eventTab === 'My registrations' && (
          <Card>
            <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
              Your confirmed event seats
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
                title="No upcoming registrations"
                description="Browse upcoming events to reserve your seat."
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
                    }}
                  >
                    <div>
                      <Link
                        href={`/investor/events/${r.event.id}`}
                        style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}
                      >
                        {r.event.name}
                      </Link>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {formatEventWhen(r.event.starts_at)} ·{' '}
                        {r.status === 'waitlisted' ? 'Waitlisted' : 'Registered'}
                      </div>
                    </div>
                    <Button
                      variant="sm"
                      onClick={() => void cancelRegistration(r.event.id, r.event.name)}
                    >
                      Cancel registration
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {eventTab === 'Past' && (
          <Card>
            <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
              Past events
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
                      fontSize: 13,
                    }}
                  >
                    <strong style={{ color: 'var(--text-primary)' }}>{r.event.name}</strong>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {formatEventWhen(r.event.starts_at)}
                      </span>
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

        <InvestorDisclaimer onLearnMore={() => toast({ title: 'Platform disclaimer opened.' })} />
      </div>

      {/* Registration confirm modal */}
      <Modal
        open={Boolean(modalEvent)}
        onOpenChange={(open) => {
          if (!open) setModalEvent(null);
        }}
        title="Confirm registration"
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button variant="ghost" onClick={() => setModalEvent(null)} disabled={modalBusy}>
              Cancel
            </Button>
            <Button variant="primary" disabled={modalBusy} onClick={() => void confirmRegistration()}>
              {modalBusy ? 'Registering…' : 'Confirm seat'}
            </Button>
          </div>
        }
      >
        {displayModalEvent && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Event</div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{displayModalEvent.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {formatEventWhen(displayModalEvent.starts_at)} · {formatLabel(displayModalEvent.format)}
              </div>
            </div>

            {displayModalEvent.capacity != null &&
              displayModalEvent.capacity - displayModalEvent.attendee_count <= 0 && (
                <Banner>
                  This event is full — you will join the waitlist and be promoted automatically when a seat frees up.
                </Banner>
              )}

            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
              By registering you agree to the event code of conduct.
            </p>

            {modalError && <Banner>{modalError}</Banner>}
          </div>
        )}
      </Modal>
      <EventHostDrawer
        open={hostDrawerOpen}
        onOpenChange={setHostDrawerOpen}
        editing={editingEvent}
        onSaved={(saved, published) => {
          setHosted((prev) => {
            const exists = prev.some((x) => x.id === saved.id);
            return exists ? prev.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...prev];
          });
          if (published || saved.status === 'scheduled') {
            void loadEvents(null);
          }
          toast({
            title: published
              ? `"${saved.name}" published!`
              : editingEvent
                ? `"${saved.name}" updated.`
                : `"${saved.name}" saved as draft.`,
          });
        }}
      />
    </AppShell>
  );
}
