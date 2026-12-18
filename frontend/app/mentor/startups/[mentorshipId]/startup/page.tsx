'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  AppShell,
  Avatar,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  Icon,
  PageHeader,
  ProgressBar,
  SkeletonCard,
  ToastProvider,
} from '@/components/ui/index';
import { api, ApiError } from '@/lib/api/client';
import { STAGE_LABEL } from '@/lib/mentorship-labels';

type MentorshipDetail = Awaited<ReturnType<typeof api.mentorWorkspace.get>>['mentorship'];
type ReadinessBoard = Awaited<ReturnType<typeof api.mentorWorkspace.readiness>>;

function MenteeStartupProfileInner() {
  const params = useParams<{ mentorshipId?: string }>();
  const mentorshipId = params?.mentorshipId;

  const [mentorship, setMentorship] = useState<MentorshipDetail | null>(null);
  const [readiness, setReadiness] = useState<ReadinessBoard | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error' | 'notfound'>('loading');
  const [error, setError] = useState('');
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
        const { mentorship: m } = await api.mentorWorkspace.get(mentorshipId);
        if (!alive) return;
        setMentorship(m);

        if (m.startup_org_id) {
          const r = await api.mentorWorkspace.readiness(mentorshipId);
          if (alive) setReadiness(r);
        }
        setPhase('ready');
      } catch (err) {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 404) {
          setPhase('notfound');
          setError('Mentorship not found.');
        } else {
          setPhase('error');
          setError(err instanceof ApiError ? err.message : 'Could not load startup profile.');
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [mentorshipId, reload]);

  const startup = mentorship?.startup;
  const startupName = startup?.display_name || 'Startup';
  const stageMap = STAGE_LABEL as Record<string, string>;
  const startupStage = startup?.stage
    ? stageMap[startup.stage] || startup.stage
    : 'Stage not specified';
  const readinessSigned = readiness?.summary?.criteria_signed_off ?? 0;
  const readinessTotal = readiness?.summary?.criteria_total ?? 0;
  const readinessPct = readiness?.summary?.readiness_pct ?? 0;

  return (
    <AppShell role="mentor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Mentor workspace', href: '/mentor/dashboard' },
            { label: 'My startups', href: '/mentor/startups' },
            {
              label: startupName,
              href: mentorshipId ? `/mentor/startups/${mentorshipId}` : '/mentor/startups',
            },
            { label: 'Startup overview' },
          ]}
          title={`${startupName} · Overview`}
          subtitle={`Read-only view of information ${startupName} has chosen to share.`}
          actions={
            mentorship ? (
              <Link href={`/mentor/startups/${mentorship.id}`} className="fm-btn fm-btn--primary">
                Open workspace
              </Link>
            ) : undefined
          }
        />

        {phase === 'loading' && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <div className="space-y-4 xl:col-span-2">
              <SkeletonCard />
              <SkeletonCard />
            </div>
            <SkeletonCard />
          </div>
        )}

        {phase === 'notfound' && (
          <Card variant="lg">
            <EmptyState
              icon="startupProfile"
              title="Startup profile not found"
              description="This mentorship engagement does not exist or you do not have permission to view it."
              actionLabel="Back to my startups"
              actionHref="/mentor/startups"
            />
          </Card>
        )}

        {phase === 'error' && (
          <Card variant="warn">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm">
                <Icon name="warning" size={18} />
                <span>{error || 'Could not load startup profile.'}</span>
              </div>
              <Button variant="sm" onClick={() => setReload((n) => n + 1)}>
                Retry
              </Button>
            </div>
          </Card>
        )}

        {phase === 'ready' && mentorship && (
          <>
            <Banner>
              Read-only view. Showing profile and readiness details shared with you as a mentor.
            </Banner>

            <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
              <div className="space-y-4 xl:col-span-2">
                <Card variant="lg">
                  <div className="flex items-start gap-4">
                    <Avatar name={startupName} size={56} />
                    <div className="min-w-0 flex-1 space-y-2">
                      <h2 className="fm-display text-xl font-bold" style={{ color: 'var(--fm-ink)' }}>
                        {startupName}
                      </h2>
                      {startup?.tagline && (
                        <p className="text-sm" style={{ color: 'var(--fm-muted)' }}>
                          {startup.tagline}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="neutral">Stage: {startupStage}</Badge>
                        <Badge variant="soft">Verified startup</Badge>
                      </div>
                    </div>
                  </div>
                  {(startup?.sector || startup?.city) && (
                    <div
                      className="mt-4 border-t pt-3 text-xs"
                      style={{ borderColor: 'var(--fm-border)', color: 'var(--fm-muted)' }}
                    >
                      {startup?.sector && <span>Sector: {startup.sector}</span>}
                      {startup?.sector && startup?.city && <span> · </span>}
                      {startup?.city && <span>Location: {startup.city}</span>}
                    </div>
                  )}
                </Card>

                {mentorship.goal && (
                  <Card>
                    <h2 className="fm-section-title mb-3">Mentorship focus &amp; goals</h2>
                    <p className="text-xs font-medium" style={{ color: 'var(--fm-muted)' }}>
                      Primary Goal
                    </p>
                    <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--fm-ink)' }}>
                      {mentorship.goal}
                    </p>

                    {mentorship.needs && mentorship.needs.length > 0 && (
                      <div className="mt-3">
                        <p className="mb-2 text-xs font-medium" style={{ color: 'var(--fm-muted)' }}>
                          Focus Areas
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {mentorship.needs.map((n) => (
                            <Badge key={n} variant="neutral">
                              {n}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </Card>
                )}
              </div>

              <aside className="space-y-4">
                <Card>
                  <h2 className="fm-section-title mb-3">Readiness sign-off</h2>
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <ProgressBar value={readinessPct} label="Readiness progress" />
                    </div>
                    <strong className="text-xs" style={{ color: 'var(--fm-ink)' }}>
                      {readinessSigned} / {readinessTotal}
                    </strong>
                  </div>
                  <p className="mt-2 text-xs" style={{ color: 'var(--fm-muted)' }}>
                    {readiness?.summary?.is_ready
                      ? 'Investment Ready badge earned.'
                      : 'Investment Ready badge not yet earned.'}
                  </p>
                  <Link
                    href={`/mentor/startups/${mentorship.id}/readiness`}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                    style={{ color: 'var(--fm-green)' }}
                  >
                    Review sign-off checklist
                    <Icon name="next" size={12} />
                  </Link>
                </Card>

                <Card>
                  <h2 className="fm-section-title mb-3">Engagement details</h2>
                  <div className="space-y-1.5 text-xs" style={{ color: 'var(--fm-muted)' }}>
                    <p>
                      <strong style={{ color: 'var(--fm-ink)' }}>Cadence:</strong>{' '}
                      {mentorship.cadence || 'Flexible'}
                    </p>
                    <p>
                      <strong style={{ color: 'var(--fm-ink)' }}>Fee:</strong>{' '}
                      {mentorship.fee_amount
                        ? `${mentorship.currency} ${mentorship.fee_amount} per session`
                        : 'Unpaid / standard'}
                    </p>
                    {mentorship.equity_pct ? (
                      <p>
                        <strong style={{ color: 'var(--fm-ink)' }}>Equity:</strong>{' '}
                        {mentorship.equity_pct}%
                      </p>
                    ) : null}
                  </div>
                  <Link
                    href={`/mentor/startups/${mentorship.id}`}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                    style={{ color: 'var(--fm-green)' }}
                  >
                    Open mentorship workspace
                    <Icon name="next" size={12} />
                  </Link>
                </Card>
              </aside>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}

export default function MenteeStartupProfilePage() {
  return (
    <ToastProvider>
      <MenteeStartupProfileInner />
    </ToastProvider>
  );
}
