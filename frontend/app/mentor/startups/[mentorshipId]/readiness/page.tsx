'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  AppShell,
  Badge,
  Button,
  Card,
  EmptyState,
  FilterChips,
  Icon,
  Modal,
  PageHeader,
  ProgressBar,
  ProgressRing,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { api, ApiError } from '@/lib/api/client';
import { StartupReadinessSkeleton } from './loading';

const STATUS_LABEL: Record<string, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  submitted: 'Submitted for review',
  signed_off: 'Signed off',
  rejected: 'Changes requested',
};

const STAGE_LIST = [
  { id: 'idea', label: 'Idea' },
  { id: 'prototype', label: 'Prototype' },
  { id: 'early_revenue', label: 'Early revenue' },
  { id: 'growth', label: 'Growth' },
  { id: 'mature', label: 'Mature' },
] as const;

function formatDate(value?: string | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function StartupReadinessContent() {
  const params = useParams();
  const mentorshipId = params?.mentorshipId ? String(params.mentorshipId) : '';
  const { toast } = useToast();

  const [tab, setTab] = useState<'readiness' | 'exit'>('readiness');
  const [mentorship, setMentorship] = useState<any>(null);
  const [readiness, setReadiness] = useState<any>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'inactive' | 'error' | 'notfound'>('loading');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectItem, setRejectItem] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');

  const [selectedStage, setSelectedStage] = useState<string | null>(null);
  const [stagePanelItems, setStagePanelItems] = useState<any[]>([]);
  const [stagePanelLoading, setStagePanelLoading] = useState(false);

  const [stageRequests, setStageRequests] = useState<any[]>([]);
  const [stageReqBusy, setStageReqBusy] = useState(false);
  const [rejectStageReq, setRejectStageReq] = useState<any>(null);
  const [rejectStageReason, setRejectStageReason] = useState('');
  const [rejectStageError, setRejectStageError] = useState('');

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
        setMentorship(m);

        try {
          const r = await api.mentorWorkspace.readiness(mentorshipId, undefined, tab === 'exit');
          if (!alive) return;
          setReadiness(r);
          setPhase('ready');
          try {
            const reqs = await api.stage.mentorListRequests(mentorshipId);
            if (alive) setStageRequests(Array.isArray(reqs) ? reqs : []);
          } catch {
            if (alive) setStageRequests([]);
          }
        } catch (err) {
          if (!alive) return;
          if (err instanceof ApiError && err.status === 409) {
            setReadiness(null);
            setPhase('inactive');
          } else {
            setError(err instanceof ApiError ? err.message : 'Could not load readiness items.');
            setPhase('error');
          }
        }
      } catch (err) {
        if (!alive) return;
        if (err instanceof ApiError && err.status === 404) {
          setPhase('notfound');
          setError('Mentorship not found.');
        } else {
          setPhase('error');
          setError(err instanceof ApiError ? err.message : 'Could not load readiness board.');
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [mentorshipId, tab, reload]);

  const openDocument = async (fileId: string) => {
    try {
      const dl = await api.files.download(fileId, 'original', undefined, true);
      window.open(dl.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not open document.',
        variant: 'warn',
      });
    }
  };

  const openStagePanel = async (stageId: string) => {
    setSelectedStage(stageId);
    if (!mentorshipId) return;
    setStagePanelLoading(true);
    try {
      const res = await api.mentorWorkspace.readiness(mentorshipId, undefined, true, stageId as any);
      setStagePanelItems(res.items || []);
    } catch (err) {
      setStagePanelItems([]);
      toast({
        title: err instanceof ApiError ? err.message : 'Could not load stage exit criteria.',
        variant: 'warn',
      });
    } finally {
      setStagePanelLoading(false);
    }
  };

  const handleSignOff = async (item: any) => {
    if (!mentorshipId || busyId) return;
    setBusyId(item.criterion_id);
    try {
      await api.readiness.mentorSignOff(mentorshipId, item.criterion_id);
      toast({ title: `Signed off "${item.title}".` });
      setReload((n) => n + 1);
      if (selectedStage) openStagePanel(selectedStage);
    } catch (err) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not sign off this item.',
        variant: 'warn',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (item: any) => {
    if (!mentorshipId || busyId) return;
    setBusyId(item.criterion_id);
    try {
      await api.readiness.mentorRevoke(mentorshipId, item.criterion_id);
      toast({ title: `Withdrew sign-off for "${item.title}".` });
      setReload((n) => n + 1);
      if (selectedStage) openStagePanel(selectedStage);
    } catch (err) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not revoke this sign-off.',
        variant: 'warn',
      });
    } finally {
      setBusyId(null);
    }
  };

  const openReject = (item: any) => {
    setRejectItem(item);
    setRejectReason('');
    setRejectError('');
  };

  const confirmReject = async () => {
    if (!mentorshipId || !rejectItem || busyId) return;
    const reason = rejectReason.trim();
    if (!reason) {
      setRejectError('Add brief feedback explaining what needs to be updated.');
      return;
    }
    setBusyId(rejectItem.criterion_id);
    setRejectError('');
    try {
      await api.readiness.mentorReject(mentorshipId, rejectItem.criterion_id, { reason });
      toast({ title: 'Changes requested. The startup has been notified.' });
      setRejectItem(null);
      setRejectReason('');
      setReload((n) => n + 1);
      if (selectedStage) openStagePanel(selectedStage);
    } catch (err) {
      setRejectError(err instanceof ApiError ? err.message : 'Could not request changes.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveStageRequest = async (req: any) => {
    if (!mentorshipId || stageReqBusy) return;
    setStageReqBusy(true);
    try {
      await api.stage.mentorApproveRequest(mentorshipId, req.id);
      toast({ title: `Stage move to ${req.to_stage.replace('_', ' ')} approved and verified.` });
      setReload((n) => n + 1);
    } catch (err) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not approve stage request.',
        variant: 'warn',
      });
    } finally {
      setStageReqBusy(false);
    }
  };

  const confirmRejectStageRequest = async () => {
    if (!mentorshipId || !rejectStageReq || stageReqBusy) return;
    const reason = rejectStageReason.trim();
    if (!reason) {
      setRejectStageError('Provide brief feedback explaining what is needed.');
      return;
    }
    setStageReqBusy(true);
    setRejectStageError('');
    try {
      await api.stage.mentorRejectRequest(mentorshipId, rejectStageReq.id, { reason });
      toast({ title: 'Stage change request returned with feedback.' });
      setRejectStageReq(null);
      setRejectStageReason('');
      setReload((n) => n + 1);
    } catch (err) {
      setRejectStageError(err instanceof ApiError ? err.message : 'Could not reject stage request.');
    } finally {
      setStageReqBusy(false);
    }
  };

  const startup = mentorship?.startup;
  const pendingStageReq = stageRequests.find((r) => r.status === 'pending') || null;
  const startupName = startup?.display_name || 'Startup';
  const items: any[] = readiness?.items ?? [];
  const signedCount = readiness?.summary?.criteria_signed_off ?? 0;
  const totalCount = readiness?.summary?.criteria_total ?? 0;
  const scorePct = totalCount > 0 ? (readiness?.summary?.readiness_pct ?? Math.round((signedCount / totalCount) * 100)) : 0;

  return (
    <AppShell role="mentor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Mentor workspace', href: '/mentor/dashboard' },
            { label: 'My startups', href: '/mentor/startups' },
            { label: startupName, href: mentorshipId ? `/mentor/startups/${mentorshipId}` : '/mentor/startups' },
            { label: 'Readiness & stage exit' },
          ]}
          title="Readiness & stage exit reviews"
          subtitle={`Review investment readiness items and stage-by-stage exit criteria for ${startupName}.`}
          actions={
            mentorship ? (
              <Link href={`/mentor/startups/${mentorship.id}`} className="fm-btn fm-btn--ghost">
                Workspace
              </Link>
            ) : undefined
          }
        />

        {phase === 'loading' && <StartupReadinessSkeleton />}

        {phase === 'notfound' && (
          <Card variant="lg">
            <EmptyState
              icon="readiness"
              title="Readiness board not found"
              description="This mentorship engagement does not exist or you do not have permission to view it."
              actionLabel="Back to my startups"
              actionHref="/mentor/startups"
            />
          </Card>
        )}

        {phase === 'inactive' && mentorship && (
          <Card variant="lg">
            <EmptyState
              icon="readiness"
              title="Readiness review is paused"
              description={`Readiness and exit criteria sign-off is available once your mentorship with ${startupName} is active. Current status: ${mentorship.status}.`}
              actionLabel="Open workspace"
              actionHref={`/mentor/startups/${mentorship.id}`}
            />
          </Card>
        )}

        {phase === 'error' && (
          <Card variant="warn">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Icon name="warning" size={18} />
                <span>{error || 'Could not load readiness board.'}</span>
              </div>
              <Button variant="sm" onClick={() => setReload((n) => n + 1)}>
                Retry
              </Button>
            </div>
          </Card>
        )}

        {phase === 'ready' && mentorship && (
          <>
            {pendingStageReq && (
              <Card variant="warn">
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
                  <div style={{ flex: '1 1 300px', minWidth: 0 }}>
                    <div className="fm-eyebrow" style={{ color: 'var(--fm-amber-ink)' }}>
                      Pending stage change request
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 16, marginTop: 4 }}>
                      {pendingStageReq.from_stage.replace('_', ' ')} → {pendingStageReq.to_stage.replace('_', ' ')}
                    </div>
                    <p style={{ margin: '4px 0 0', fontSize: 13 }}>
                      Requested by <strong>{pendingStageReq.requested_by_name || startupName}</strong>
                      {pendingStageReq.reason ? ` · "${pendingStageReq.reason}"` : ''}
                    </p>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <Button
                      variant="primary"
                      loading={stageReqBusy}
                      onClick={() => handleApproveStageRequest(pendingStageReq)}
                    >
                      Approve &amp; verify
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={stageReqBusy}
                      onClick={() => {
                        setRejectStageReq(pendingStageReq);
                        setRejectStageReason('');
                        setRejectStageError('');
                      }}
                    >
                      Request changes
                    </Button>
                  </div>
                </div>
              </Card>
            )}
            <div className="fm-row">
              <Card variant="hero" style={{ flex: '1 1 280px', minWidth: 0 }}>
                <div className="fm-eyebrow" style={{ color: 'var(--fm-gold)', marginBottom: 12 }}>
                  {tab === 'readiness' ? 'Readiness score' : 'Stage exit criteria'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <ProgressRing value={scorePct} size={108} strokeWidth={10} />
                  <div>
                    <div style={{ fontSize: 12, color: 'rgba(246, 241, 231, 0.78)' }}>
                      {totalCount > 0 ? 'out of 100' : 'no criteria'}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--fm-cream)', marginTop: 4 }}>
                      {totalCount > 0 ? `${signedCount} of ${totalCount} signed off` : 'Not configured yet'}
                    </div>
                    {tab === 'readiness' && totalCount > 0 && (
                      <div style={{ marginTop: 10 }}>
                        <Badge variant={readiness?.summary?.is_ready ? 'soft' : 'warn'}>
                          {readiness?.summary?.is_ready ? 'Investment Ready' : 'Badge not yet earned'}
                        </Badge>
                      </div>
                    )}
                  </div>
                </div>
              </Card>

              <Card variant="lg" style={{ flex: '2 1 360px', minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
                <div>
                  <h2 className="fm-section-title">Sign-off progress</h2>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, marginTop: 14, marginBottom: 8 }}>
                    <span>{totalCount > 0 ? `${signedCount} of ${totalCount} items signed off` : 'No items'}</span>
                    <strong>{scorePct}%</strong>
                  </div>
                  <ProgressBar value={scorePct} label="Sign-off progress" />
                </div>
                <p className="fm-muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
                  {tab === 'readiness'
                    ? "Sign off or request changes on submitted readiness items. Your decisions immediately update the startup's investment readiness status and notify the team."
                    : "Review submitted exit criteria for the startup's current stage. Exit criteria are tracked separately from the overall investment readiness score."}
                </p>
              </Card>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <FilterChips
                  ariaLabel="Review list"
                  value={tab}
                  onChange={(v) => setTab(v as 'readiness' | 'exit')}
                  options={[
                    { value: 'readiness', label: 'Investment readiness (6 core items)' },
                    { value: 'exit', label: 'Stage exit criteria (by stage)' },
                  ]}
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <span className="fm-muted" style={{ fontSize: 12, marginRight: 4 }}>Open stage panel:</span>
                  {STAGE_LIST.map((st, idx) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => openStagePanel(st.id)}
                      className={`fm-btn ${selectedStage === st.id ? 'fm-btn--dark' : 'fm-btn--ghost'}`}
                      style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                    >
                      {idx + 1}. {st.label}
                    </button>
                  ))}
                </div>
              </div>
              <p className="fm-muted" style={{ margin: 0, fontSize: 12 }}>
                {tab === 'readiness'
                  ? 'Investment readiness covers the 6 core items that count toward the startup’s Investment Ready badge.'
                  : 'Stage exit criteria track milestones inside each startup stage (Idea → Mature) and do not change the readiness score.'}
              </p>
            </div>

            <div className="fm-row" style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: '1.5 1 400px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {items.length > 0 ? (
                  items.map((item: any) => {
                    const isSigned = item.status === 'signed_off';
                    const isSubmitted = item.status === 'submitted';
                    const isRejected = item.status === 'rejected';
                    const isBusy = busyId === item.criterion_id;
                    const signedByMe = isSigned && item.signed_off_mentorship_id === mentorship.id;
                    const signedOn = formatDate(item.signed_off_at);

                    return (
                      <Card key={item.criterion_id}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
                          <span
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: '50%',
                              display: 'grid',
                              placeItems: 'center',
                              flexShrink: 0,
                              background: isSigned
                                ? 'var(--fm-green-soft)'
                                : isSubmitted || isRejected
                                  ? 'var(--fm-amber-bg)'
                                  : 'var(--fm-bg)',
                              color: isSigned
                                ? 'var(--fm-green)'
                                : isSubmitted || isRejected
                                  ? 'var(--fm-amber-ink)'
                                  : 'var(--fm-muted)',
                            }}
                            aria-hidden="true"
                          >
                            <Icon name={isSigned ? 'done' : isSubmitted || isRejected ? 'runway' : 'stageToolkit'} size={16} />
                          </span>

                          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--fm-ink)' }}>
                                {item.title}
                              </h3>
                              <Badge variant={isSigned ? 'soft' : isSubmitted || isRejected ? 'warn' : 'neutral'}>
                                {STATUS_LABEL[item.status] || item.status}
                              </Badge>
                            </div>

                            {item.description && (
                              <p className="fm-muted" style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.5 }}>
                                {item.description}
                              </p>
                            )}

                            <div
                              style={{
                                marginTop: 10,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                                fontSize: 13,
                                color: item.evidence ? 'var(--fm-ink)' : 'var(--fm-muted)',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                                <Icon name="documents" size={15} />
                                <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                                  {item.evidence || (item.evidence_file_id ? 'Document attached' : 'No evidence submitted yet.')}
                                </span>
                              </div>
                              {item.evidence_file_id && (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => openDocument(item.evidence_file_id)}
                                    className="fm-btn fm-btn--ghost"
                                    style={{ minHeight: 30, padding: '0 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                                  >
                                    <Icon name="openElsewhere" size={13} />
                                    <span>{item.evidence_file_name || 'View attached document'}</span>
                                  </button>
                                </div>
                              )}
                            </div>

                            {isRejected && item.notes && (
                              <div
                                style={{
                                  marginTop: 10,
                                  padding: '10px 12px',
                                  borderRadius: 'var(--fm-r-sm)',
                                  background: 'var(--fm-amber-bg)',
                                  border: '1px solid var(--fm-amber-border)',
                                  color: 'var(--fm-amber-ink)',
                                  fontSize: 12,
                                  lineHeight: 1.45,
                                }}
                              >
                                Changes requested: {item.notes}
                              </div>
                            )}

                            {isSigned && (
                              <div style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: 'var(--fm-green)' }}>
                                Signed off
                                {item.signed_off_by_name ? ` by ${item.signed_off_by_name}` : ''}
                                {signedOn ? ` · ${signedOn}` : ''}
                              </div>
                            )}

                            {isSubmitted && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                                <Button
                                  variant="primary"
                                  loading={isBusy}
                                  disabled={Boolean(busyId)}
                                  onClick={() => handleSignOff(item)}
                                  style={{ minHeight: 36, padding: '0 14px', fontSize: 13 }}
                                >
                                  Sign off
                                </Button>
                                <Button
                                  variant="ghost"
                                  disabled={Boolean(busyId)}
                                  onClick={() => openReject(item)}
                                  style={{ minHeight: 36, padding: '0 14px', fontSize: 13 }}
                                >
                                  Request changes
                                </Button>
                              </div>
                            )}

                            {signedByMe && (
                              <div style={{ marginTop: 12 }}>
                                <Button
                                  variant="sm"
                                  loading={isBusy}
                                  disabled={Boolean(busyId)}
                                  onClick={() => handleRevoke(item)}
                                >
                                  Revoke sign-off
                                </Button>
                              </div>
                            )}
                          </div>
                        </div>
                      </Card>
                    );
                  })
                ) : (
                  <Card variant="lg">
                    <EmptyState
                      icon="readiness"
                      title={tab === 'readiness' ? 'No readiness criteria configured yet' : 'No exit criteria for this stage'}
                      description={`Criteria for ${startupName} will appear here once published.`}
                      actionLabel="Open full workspace"
                      actionHref={`/mentor/startups/${mentorship.id}`}
                    />
                  </Card>
                )}
              </div>

              <aside style={{ flex: '1 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)', position: 'sticky', top: 20 }}>
                {selectedStage && (
                  <Card variant="lg">
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
                      <div>
                        <div className="fm-eyebrow">Stage exit criteria</div>
                        <h2 className="fm-section-title" style={{ fontSize: 16, marginTop: 4 }}>
                          {STAGE_LIST.find((s) => s.id === selectedStage)?.label || selectedStage}
                        </h2>
                      </div>
                      <Button variant="ghost" onClick={() => setSelectedStage(null)} style={{ minHeight: 30, padding: '0 8px' }}>
                        ×
                      </Button>
                    </div>
                    {stagePanelLoading ? (
                      <p className="fm-muted" style={{ fontSize: 13, margin: 0 }}>Loading stage criteria…</p>
                    ) : stagePanelItems.length === 0 ? (
                      <p className="fm-muted" style={{ fontSize: 13, margin: 0 }}>No exit criteria published for this stage.</p>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {stagePanelItems.map((si: any) => {
                          const isBusy = busyId === si.criterion_id;
                          const isSub = si.status === 'submitted';
                          const isSig = si.status === 'signed_off';
                          const byMe = isSig && si.signed_off_mentorship_id === mentorship.id;
                          return (
                            <div
                              key={si.criterion_id}
                              style={{
                                padding: 10,
                                borderRadius: 12,
                                border: '1px solid var(--fm-border)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
                                <strong style={{ fontSize: 12 }}>{si.title}</strong>
                                <Badge variant={isSig ? 'soft' : isSub || si.status === 'rejected' ? 'warn' : 'neutral'}>
                                  {STATUS_LABEL[si.status] || si.status}
                                </Badge>
                              </div>
                              {si.evidence && (
                                <p className="fm-muted" style={{ fontSize: 12, margin: 0, whiteSpace: 'pre-wrap' }}>{si.evidence}</p>
                              )}
                              {si.evidence_file_id && (
                                <button
                                  type="button"
                                  onClick={() => openDocument(si.evidence_file_id)}
                                  className="fm-link"
                                  style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', fontSize: 12, cursor: 'pointer' }}
                                >
                                  View document: {si.evidence_file_name || 'Attachment'}
                                </button>
                              )}
                              {isSub && (
                                <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                                  <Button variant="primary" loading={isBusy} disabled={Boolean(busyId)} onClick={() => handleSignOff(si)} style={{ minHeight: 28, padding: '0 10px', fontSize: 11 }}>
                                    Sign off
                                  </Button>
                                  <Button variant="ghost" disabled={Boolean(busyId)} onClick={() => openReject(si)} style={{ minHeight: 28, padding: '0 10px', fontSize: 11 }}>
                                    Request changes
                                  </Button>
                                </div>
                              )}
                              {byMe && (
                                <div>
                                  <Button variant="sm" loading={isBusy} disabled={Boolean(busyId)} onClick={() => handleRevoke(si)}>
                                    Revoke
                                  </Button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                )}
                <Card variant="lg">
                  <h2 className="fm-section-title" style={{ fontSize: 16 }}>Startup details</h2>
                  <div style={{ marginTop: 10 }}>
                    <strong style={{ fontSize: 15 }}>{startupName}</strong>
                    <div className="fm-muted" style={{ fontSize: 13, marginTop: 4 }}>
                      {startup?.stage ? startup.stage.replace('_', ' ') : 'Stage not specified'}
                    </div>
                  </div>
                  <div style={{ marginTop: 14, borderTop: '1px solid var(--fm-border)', paddingTop: 12 }}>
                    <Link href={`/mentor/startups/${mentorship.id}`} className="fm-link" style={{ fontSize: 13 }}>
                      Open full workspace
                    </Link>
                  </div>
                </Card>
              </aside>
            </div>
          </>
        )}

        <Modal
          open={Boolean(rejectItem)}
          onOpenChange={(open) => {
            if (!open) setRejectItem(null);
          }}
          title="Request changes"
          description={rejectItem ? `Share what ${startupName} should update for "${rejectItem.title}".` : undefined}
          footer={
            <>
              <Button variant="ghost" onClick={() => setRejectItem(null)}>Cancel</Button>
              <Button
                variant="dark"
                loading={Boolean(rejectItem && busyId === rejectItem.criterion_id)}
                onClick={confirmReject}
              >
                Send feedback
              </Button>
            </>
          }
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
            Feedback for the startup
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Explain what evidence is missing or needs clarification…"
              style={{
                borderRadius: 'var(--fm-r-sm)',
                border: '1px solid var(--fm-border)',
                padding: 12,
                fontWeight: 400,
              }}
            />
            {rejectError && (
              <span style={{ color: 'var(--fm-amber-ink)', fontSize: 12, fontWeight: 500 }}>
                {rejectError}
              </span>
            )}
          </label>
        </Modal>

        <Modal
          open={Boolean(rejectStageReq)}
          onOpenChange={(open) => {
            if (!open) setRejectStageReq(null);
          }}
          title="Return stage change request"
          description={
            rejectStageReq
              ? `Explain what ${startupName} should complete before moving from ${rejectStageReq.from_stage.replace('_', ' ')} to ${rejectStageReq.to_stage.replace('_', ' ')}.`
              : undefined
          }
          footer={
            <>
              <Button variant="ghost" onClick={() => setRejectStageReq(null)}>Cancel</Button>
              <Button variant="dark" loading={stageReqBusy} onClick={confirmRejectStageRequest}>
                Send feedback
              </Button>
            </>
          }
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
            Feedback
            <textarea
              value={rejectStageReason}
              onChange={(e) => setRejectStageReason(e.target.value)}
              rows={4}
              maxLength={500}
              placeholder="Share what needs to be completed first…"
              style={{
                borderRadius: 'var(--fm-r-sm)',
                border: '1px solid var(--fm-border)',
                padding: 12,
                fontWeight: 400,
              }}
            />
            {rejectStageError && (
              <span style={{ color: 'var(--fm-amber-ink)', fontSize: 12, fontWeight: 500 }}>
                {rejectStageError}
              </span>
            )}
          </label>
        </Modal>
      </div>
    </AppShell>
  );
}

export default function StartupReadinessPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<StartupReadinessSkeleton />}>
        <StartupReadinessContent />
      </Suspense>
    </ToastProvider>
  );
}
