'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { api, ApiError } from '@/lib/api/client';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  Icon,
  Modal,
  PageHeader,
  ProgressBar,
  ProgressRing,
  SkeletonCard,
  SkeletonTable,
  StageStepper,
  StatCard,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { StagePageSkeleton } from './loading';

const stages = [
  {
    id: 'idea',
    title: 'Idea',
    focus: 'Validate the problem and market',
    goal: 'Validated problem and a defined target customer.',
  },
  {
    id: 'prototype',
    title: 'Prototype',
    focus: 'Build and test an MVP',
    goal: 'A working MVP with first test users.',
  },
  {
    id: 'early-revenue',
    title: 'Early revenue',
    focus: 'Prove traction',
    goal: 'Recurring revenue and a repeatable sales motion.',
  },
  {
    id: 'growth',
    title: 'Growth',
    focus: 'Scale a repeatable engine',
    goal: 'Repeatable growth with healthy unit economics.',
  },
  {
    id: 'mature',
    title: 'Mature',
    focus: 'Scale and raise growth capital',
    goal: 'Ongoing growth, stronger governance and growth capital readiness.',
  },
];

const TOOL_WORKSPACE_LINK: Record<string, { href: string; label: string }> = {
  roadmap_sprint_board: { href: '/startup/tasks', label: 'Open tasks' },
  grants_incubators: { href: '/startup/opportunities', label: 'Explore opportunities' },
  revenue_burn: { href: '/startup/analytics', label: 'Open analytics' },
  kpi_tracker: { href: '/startup/analytics', label: 'Open analytics' },
  hiring_requests: { href: '/startup/hiring', label: 'Open hiring' },
  growth_dashboard: { href: '/startup/analytics', label: 'Open analytics' },
  hiring_plan: { href: '/startup/hiring', label: 'Open hiring' },
  investor_updates: { href: '/startup/investors', label: 'Open investors' },
  board_investor_reporting: { href: '/startup/investors', label: 'Open investors' },
  data_room: { href: '/startup/data-room', label: 'Open data room' },
};

const STAGE_RESOURCES: Record<string, { label: string; href: string }[]> = {
  idea: [
    { label: 'Readiness checklist', href: '/startup/readiness' },
    { label: 'Tasks & milestones', href: '/startup/tasks' },
    { label: 'Find a mentor', href: '/startup/mentors' },
    { label: 'Community discussions', href: '/startup/community' },
  ],
  prototype: [
    { label: 'Tasks & sprint board', href: '/startup/tasks' },
    { label: 'Grants & opportunities', href: '/startup/opportunities' },
    { label: 'Readiness checklist', href: '/startup/readiness' },
    { label: 'Find a mentor', href: '/startup/mentors' },
  ],
  'early-revenue': [
    { label: 'Analytics & metrics', href: '/startup/analytics' },
    { label: 'Hiring workspace', href: '/startup/hiring' },
    { label: 'Investor hub', href: '/startup/investors' },
    { label: 'Data room', href: '/startup/data-room' },
  ],
  growth: [
    { label: 'Analytics & metrics', href: '/startup/analytics' },
    { label: 'Hiring workspace', href: '/startup/hiring' },
    { label: 'Funding rounds', href: '/startup/rounds' },
    { label: 'Data room', href: '/startup/data-room' },
  ],
  mature: [
    { label: 'Investor hub', href: '/startup/investors' },
    { label: 'Funding rounds', href: '/startup/rounds' },
    { label: 'Data room', href: '/startup/data-room' },
    { label: 'Team management', href: '/startup/team' },
  ],
};

const paths = [
  '/startup/stage/idea',
  '/startup/stage/prototype',
  '/startup/stage/early-revenue',
  '/startup/stage/growth',
  '/startup/stage/mature',
];

const STAGE_STEPS = stages.map((s) => ({ id: s.id, label: s.title }));

const API_TO_URL: Record<string, string> = {
  idea: 'idea',
  prototype: 'prototype',
  early_revenue: 'early-revenue',
  growth: 'growth',
  mature: 'mature',
};

const EDIT_ROLES = ['owner', 'admin', 'member'];
const STAGE_CHANGE_ROLES = ['owner', 'admin'];

const VERIFICATION_LABEL: Record<string, string> = {
  verified: 'Verified',
  admin_verified: 'Admin verified',
  self_reported: 'Self-reported',
};

const TOOL_ICON_NAME: Record<string, any> = {
  idea_canvas: 'stageToolkit',
  interview_tracker: 'team',
  market_sizing: 'analytics',
  customer_persona: 'tasks',
  roadmap_sprint_board: 'tasks',
  prototype_feedback_log: 'readiness',
  user_testing_tracker: 'team',
  grants_incubators: 'startupProfile',
  sales_pipeline: 'hiring',
  revenue_burn: 'commitments',
  kpi_tracker: 'analytics',
  hiring_requests: 'team',
  growth_dashboard: 'analytics',
  channel_experiments: 'stageToolkit',
  hiring_plan: 'team',
  investor_updates: 'notifications',
  finance_cap_table: 'commitments',
  hr_payroll: 'team',
  board_investor_reporting: 'documents',
  data_room: 'documents',
};

const STAGE_LABEL: Record<string, string> = {
  idea: 'Idea',
  prototype: 'Prototype',
  early_revenue: 'Early revenue',
  growth: 'Growth',
  mature: 'Mature',
};

const TOOL_STATUS_LABEL: Record<string, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  done: 'Complete',
};

const CRITERION_LABEL: Record<string, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  submitted: 'Submitted for review',
  signed_off: 'Approved',
  rejected: 'Changes requested',
};

function criterionBadgeVariant(status: string) {
  if (status === 'signed_off') return 'soft';
  if (status === 'submitted' || status === 'rejected') return 'warn';
  return 'neutral';
}

function StagePageInner({ stage }: { stage: string }) {
  const isOverview = stage === 'overview';
  const { user } = useAuth() as any;
  const { toast } = useToast();

  const [org, setOrg] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [loadStatus, setLoadStatus] = useState('loading');
  const [tool, setTool] = useState<any>(null);
  const [request, setRequest] = useState(false);
  const [targetStageId, setTargetStageId] = useState('');
  const [savingStage, setSavingStage] = useState(false);
  const [stageReason, setStageReason] = useState('');

  const [summary, setSummary] = useState<any>(null);
  const [criteria, setCriteria] = useState<any[]>([]);
  const [criteriaPhase, setCriteriaPhase] = useState('loading');
  const [history, setHistory] = useState<any[]>([]);
  const [historyPhase, setHistoryPhase] = useState('loading');
  const [tools, setTools] = useState<any[]>([]);
  const [toolsPhase, setToolsPhase] = useState('loading');
  const [mentorInfo, setMentorInfo] = useState<any>(null);
  const [mentorLoaded, setMentorLoaded] = useState(false);
  const [stageRequests, setStageRequests] = useState<any[]>([]);
  const [cancellingReq, setCancellingReq] = useState(false);
  const [stageError, setStageError] = useState('');

  const criteriaReqRef = useRef(0);
  const toolsReqRef = useRef(0);

  const [toolStatus, setToolStatus] = useState('not_started');
  const [toolProgress, setToolProgress] = useState(0);
  const [toolNotes, setToolNotes] = useState('');
  const [savingTool, setSavingTool] = useState(false);
  const [toolError, setToolError] = useState('');

  const [evidenceCriterion, setEvidenceCriterion] = useState<any>(null);
  const [evidenceDraft, setEvidenceDraft] = useState('');
  const [evidenceFileId, setEvidenceFileId] = useState<string | null>(null);
  const [evidenceFileName, setEvidenceFileName] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [evidenceError, setEvidenceError] = useState('');
  const [busyCriterionId, setBusyCriterionId] = useState<string | null>(null);

  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [panelCriteria, setPanelCriteria] = useState<any[]>([]);
  const [panelLoading, setPanelLoading] = useState(false);
  const [panelTools, setPanelTools] = useState<any[]>([]);

  const notify = (title: string, variant: 'default' | 'warn' = 'default') => toast({ title, variant });

  const loadSummary = async (orgId: string) => {
    try {
      setSummary(await api.stage.summary(orgId));
    } catch (err: any) {
      notify(err instanceof ApiError ? err.message : 'Could not load the stage summary.', 'warn');
    }
  };

  const loadHistory = async (orgId: string) => {
    setHistoryPhase('loading');
    try {
      const page = await api.stage.history(orgId, { limit: 20 });
      setHistory(page.items);
      setHistoryPhase('ready');
    } catch {
      setHistoryPhase('error');
    }
  };

  const loadCriteria = async (orgId: string, apiStage: any) => {
    const reqId = ++criteriaReqRef.current;
    setCriteriaPhase('loading');
    try {
      const board = await api.stage.criteria(orgId, apiStage);
      if (reqId !== criteriaReqRef.current) return;
      setCriteria(board.items);
      setCriteriaPhase('ready');
    } catch {
      if (reqId !== criteriaReqRef.current) return;
      setCriteriaPhase('error');
    }
  };

  const loadTools = async (orgId: string, apiStage: any) => {
    const reqId = ++toolsReqRef.current;
    setToolsPhase('loading');
    try {
      const board = await api.stage.tools(orgId, apiStage);
      if (reqId !== toolsReqRef.current) return;
      setTools(board.items);
      setToolsPhase('ready');
    } catch {
      if (reqId !== toolsReqRef.current) return;
      setToolsPhase('error');
    }
  };

  const loadRequests = async (orgId: string) => {
    try {
      const items = await api.stage.listRequests(orgId);
      setStageRequests(Array.isArray(items) ? items : []);
    } catch {
      setStageRequests([]);
    }
  };

  const loadMentor = async () => {
    try {
      const page = await api.mentorships.list({ side: 'startup', limit: 20 });
      const items = page.items || [];
      const active = items.find((m: any) => m.status === 'active') || null;
      const paused = items.find((m: any) => m.status === 'paused') || null;
      setMentorInfo(active || paused || null);
    } catch {
      setMentorInfo(null);
    } finally {
      setMentorLoaded(true);
    }
  };

  const load = async () => {
    setLoadStatus('loading');
    try {
      const orgs = await api.organizations.mine();
      const startup = orgs.find((o) => o.type === 'startup') || null;
      if (!startup) {
        setLoadStatus('none');
        return;
      }
      const prof = await api.startupProfile.get(startup.id);
      setOrg(startup);
      setProfile(prof);
      setLoadStatus('ready');
      loadSummary(startup.id);
      loadHistory(startup.id);
      loadRequests(startup.id);
      loadMentor();
    } catch (err: any) {
      setLoadStatus('error');
      notify(err instanceof ApiError ? err.message : 'Could not load your stage.', 'warn');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const storedUrlId = profile ? API_TO_URL[profile.stage] || 'idea' : null;
  const storedIdx = storedUrlId ? Math.max(stages.findIndex((s) => s.id === storedUrlId), 0) : -1;
  const idx = isOverview ? Math.max(storedIdx, 0) : Math.max(stages.findIndex((s) => s.id === stage), 0);
  const current = stages[idx];
  const canEdit = !!org && EDIT_ROLES.includes(org.my_role);
  const canChangeStage = !!org && STAGE_CHANGE_ROLES.includes(org.my_role);
  const pendingRequest = stageRequests.find((r) => r.status === 'pending') || null;
  const hasActiveMentor = Boolean(summary?.has_active_mentor || mentorInfo?.status === 'active');
  const nextStage = storedIdx >= 0 && storedIdx < stages.length - 1 ? stages[storedIdx + 1] : null;

  const pageStage = isOverview ? storedUrlId : stage;
  const pageApiStage = pageStage === 'early-revenue' ? 'early_revenue' : pageStage;

  useEffect(() => {
    if (!org || !pageApiStage) return;
    loadCriteria(org.id, pageApiStage);
    loadTools(org.id, pageApiStage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org?.id, pageApiStage]);

  const doneCount = criteria.filter((c) => c.status === 'signed_off').length;
  const totalCriteria = criteria.length;
  const progressPct = totalCriteria ? Math.round((100 * doneCount) / totalCriteria) : 0;
  const upcoming = (i: number) => storedIdx >= 0 && i > storedIdx;
  const completed = (i: number) => storedIdx >= 0 && i < storedIdx;
  const storedStageObj = storedIdx >= 0 ? stages[storedIdx] : null;
  const isViewingOtherStage = !isOverview && storedIdx >= 0 && stage !== storedUrlId;

  const openStageModal = (preferredId?: string) => {
    const fallback = preferredId || nextStage?.id || stages.find((s) => s.id !== storedUrlId)?.id || '';
    setTargetStageId(fallback);
    setStageReason('');
    setStageError('');
    setRequest(true);
  };

  const targetStageObj = stages.find((s) => s.id === targetStageId) || null;
  const targetIdx = stages.findIndex((s) => s.id === targetStageId);
  const isMovingForward = storedIdx >= 0 && targetIdx > storedIdx;
  const hasIncompleteCriteria = isMovingForward && totalCriteria > 0 && doneCount < totalCriteria;
  const blockedByIncomplete = hasActiveMentor && hasIncompleteCriteria;
  const needsReason = !hasActiveMentor && hasIncompleteCriteria;

  const confirmStageChange = async () => {
    if (!targetStageObj || !org || savingStage) return;
    if (blockedByIncomplete) {
      setStageError(
        `Complete all ${totalCriteria} exit criteria before sending for mentor approval (${doneCount} of ${totalCriteria} approved).`
      );
      return;
    }
    const cleanedReason = stageReason.trim();
    if (needsReason && cleanedReason.length < 10) {
      setStageError('Provide a reason (at least 10 characters) when moving forward with incomplete exit criteria.');
      return;
    }
    setSavingStage(true);
    setStageError('');
    try {
      const apiStage = targetStageObj.id === 'early-revenue' ? 'early_revenue' : targetStageObj.id;
      const result = await api.stage.requestChange(org.id, {
        stage: apiStage as any,
        reason: cleanedReason === '' ? null : cleanedReason,
      });
      setSummary(result.summary);
      setProfile(await api.startupProfile.get(org.id));
      setRequest(false);
      setStageReason('');
      loadHistory(org.id);
      loadRequests(org.id);
      if (result.outcome === 'pending_mentor_approval') {
        notify(`Stage change request sent to your active mentor for ${targetStageObj.title}.`);
      } else {
        notify(`Stage updated to ${targetStageObj.title} (self-reported).`);
      }
    } catch (err: any) {
      setStageError(err instanceof ApiError ? err.message : 'Could not update the stage.');
    } finally {
      setSavingStage(false);
    }
  };

  const cancelPendingRequest = async () => {
    if (!org || !pendingRequest || cancellingReq) return;
    setCancellingReq(true);
    try {
      await api.stage.cancelRequest(org.id, pendingRequest.id);
      notify('Stage change request cancelled.');
      loadSummary(org.id);
      loadRequests(org.id);
    } catch (err: any) {
      notify(err instanceof ApiError ? err.message : 'Could not cancel request.', 'warn');
    } finally {
      setCancellingReq(false);
    }
  };

  const openTool = (t: any) => {
    setTool(t);
    setToolStatus(t.status);
    setToolProgress(t.progress);
    setToolNotes(t.notes || '');
    setToolError('');
  };

  const handleToolStatusChange = (nextStatus: string) => {
    setToolStatus(nextStatus);
    if (nextStatus === 'not_started') {
      setToolProgress(0);
    } else if (nextStatus === 'done') {
      setToolProgress(100);
    } else if (toolProgress === 0 || toolProgress === 100) {
      setToolProgress(25);
    }
  };

  const handleToolProgressChange = (nextProgress: number) => {
    setToolProgress(nextProgress);
    if (nextProgress === 0) {
      setToolStatus('not_started');
    } else if (nextProgress === 100) {
      setToolStatus('done');
    } else {
      setToolStatus('in_progress');
    }
  };

  const saveTool = async () => {
    if (!org || !tool || savingTool) return;
    setSavingTool(true);
    setToolError('');
    try {
      const saved = await api.stage.updateTool(org.id, tool.tool_key, {
        status: toolStatus as any,
        progress: toolProgress,
        notes: toolNotes.trim() === '' ? null : toolNotes,
      });
      setTools((prev) => prev.map((x) => (x.tool_key === saved.tool_key ? saved : x)));
      setTool(saved);
      notify(`${saved.name} saved.`);
    } catch (err: any) {
      setToolError(err instanceof ApiError ? err.message : 'Could not save this tool.');
    } finally {
      setSavingTool(false);
    }
  };

  const openCriterionEvidence = (c: any) => {
    setEvidenceCriterion(c);
    setEvidenceDraft(c.evidence || '');
    setEvidenceFileId(c.evidence_file_id || null);
    setEvidenceFileName(c.evidence_file_name || null);
    setEvidenceError('');
  };

  const handleEvidenceFileUpload = async (file: File | null) => {
    if (!file || !org) return;
    setUploadingFile(true);
    setEvidenceError('');
    try {
      const uploaded = await api.files.uploadOrganization(org.id, 'document', file);
      setEvidenceFileId(uploaded.id);
      setEvidenceFileName(uploaded.file_name);
      notify(`Attached ${uploaded.file_name}.`);
    } catch (err: any) {
      setEvidenceError(err instanceof ApiError ? err.message : 'Could not upload document.');
    } finally {
      setUploadingFile(false);
    }
  };

  const openDocument = async (fileId: string) => {
    try {
      const dl = await api.files.download(fileId, 'original', undefined, true);
      window.open(dl.url, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      notify(err instanceof ApiError ? err.message : 'Could not open document.', 'warn');
    }
  };

  const selectStagePanel = async (stageUrlId: string) => {
    setSelectedStageId(stageUrlId);
    if (!org) return;
    const apiStage = stageUrlId === 'early-revenue' ? 'early_revenue' : stageUrlId;
    setPanelLoading(true);
    try {
      const [cBoard, tBoard] = await Promise.all([
        api.stage.criteria(org.id, apiStage as any),
        api.stage.tools(org.id, apiStage as any),
      ]);
      setPanelCriteria(cBoard.items || []);
      setPanelTools(tBoard.items || []);
    } catch {
      setPanelCriteria([]);
      setPanelTools([]);
    } finally {
      setPanelLoading(false);
    }
  };

  const saveCriterionEvidence = async () => {
    if (!org || !evidenceCriterion || busyCriterionId) return;
    if (!evidenceDraft.trim() && !evidenceFileId) {
      setEvidenceError('Add evidence text or attach a document before saving.');
      return;
    }
    setBusyCriterionId(evidenceCriterion.criterion_id);
    setEvidenceError('');
    try {
      const updated = await api.readiness.update(org.id, evidenceCriterion.criterion_id, {
        evidence: evidenceDraft.trim() || null,
        evidence_file_id: evidenceFileId,
      } as any);
      setCriteria((prev) => prev.map((x) => (x.criterion_id === updated.criterion_id ? updated : x)));
      setPanelCriteria((prev) => prev.map((x) => (x.criterion_id === updated.criterion_id ? updated : x)));
      setEvidenceCriterion(null);
      setEvidenceDraft('');
      setEvidenceFileId(null);
      setEvidenceFileName(null);
      notify('Evidence saved.');
    } catch (err: any) {
      setEvidenceError(err instanceof ApiError ? err.message : 'Could not save evidence.');
    } finally {
      setBusyCriterionId(null);
    }
  };

  const submitCriterion = async (c: any) => {
    if (!org || busyCriterionId) return;
    setBusyCriterionId(c.criterion_id);
    try {
      const updated = await api.readiness.submit(org.id, c.criterion_id);
      setCriteria((prev) => prev.map((x) => (x.criterion_id === updated.criterion_id ? updated : x)));
      setPanelCriteria((prev) => prev.map((x) => (x.criterion_id === updated.criterion_id ? updated : x)));
      notify('Submitted for mentor & platform review.');
    } catch (err: any) {
      notify(err instanceof ApiError ? err.message : 'Could not submit this criterion.', 'warn');
    } finally {
      setBusyCriterionId(null);
    }
  };

  const withdrawCriterion = async (c: any) => {
    if (!org || busyCriterionId) return;
    setBusyCriterionId(c.criterion_id);
    try {
      const updated = await api.readiness.withdraw(org.id, c.criterion_id);
      setCriteria((prev) => prev.map((x) => (x.criterion_id === updated.criterion_id ? updated : x)));
      setPanelCriteria((prev) => prev.map((x) => (x.criterion_id === updated.criterion_id ? updated : x)));
      notify('Submission withdrawn.');
    } catch (err: any) {
      notify(err instanceof ApiError ? err.message : 'Could not withdraw this submission.', 'warn');
    } finally {
      setBusyCriterionId(null);
    }
  };

  const updatedLabel = profile
    ? new Date(profile.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
    : '—';

  return (
    <AppShell role="startup" userName={user?.display_name} userAvatarUrl={user?.avatar_url}>
      {loadStatus === 'loading' ? (
        <StagePageSkeleton />
      ) : loadStatus === 'error' ? (
        <>
          <PageHeader
            breadcrumbs={[{ label: 'Startup · Stage toolkit' }]}
            title={isOverview ? 'Your stage' : `${current.title} toolkit`}
            subtitle={isOverview ? 'Where you are and what it takes to move up.' : `${current.focus}.`}
          />
          <Card variant="warn" role="alert">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
              <div>
                <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                  Could not load your stage
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: 14 }}>Please check your connection and try again.</p>
              </div>
              <Button variant="dark" onClick={load}>Retry</Button>
            </div>
          </Card>
        </>
      ) : loadStatus === 'none' ? (
        <EmptyState
          icon="startupProfile"
          title="No startup organization yet"
          description="Create your startup organization to track your stage and toolkit."
          actionLabel="Go to profile"
          actionHref="/startup/profile"
        />
      ) : (
        <>
          <PageHeader
            breadcrumbs={[
              { label: org?.name || 'Startup', href: '/startup/dashboard' },
              { label: 'Stage toolkit' },
            ]}
            title={isOverview ? 'Your stage' : `${current.title} toolkit`}
            subtitle={isOverview ? 'Where you are and what it takes to move up.' : `${current.focus}.`}
            actions={
              isOverview ? (
                <Button
                  variant="dark"
                  disabled={!canChangeStage || Boolean(pendingRequest)}
                  loading={savingStage}
                  title={
                    !canChangeStage
                      ? 'Only workspace owners and admins can change the stage.'
                      : pendingRequest
                        ? 'A stage change request is already pending mentor approval.'
                        : undefined
                  }
                  onClick={() => openStageModal(nextStage?.id)}
                >
                  {pendingRequest
                    ? 'Approval pending'
                    : hasActiveMentor
                      ? nextStage
                        ? `Request move to ${nextStage.title}`
                        : 'Request stage change'
                      : nextStage
                        ? `Move to ${nextStage.title}`
                        : 'Change stage'}
                </Button>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {isViewingOtherStage && canChangeStage && !pendingRequest && (
                    <Button variant="dark" onClick={() => openStageModal(current.id)}>
                      {hasActiveMentor ? 'Request this stage' : 'Set as current stage'}
                    </Button>
                  )}
                  <Link href="/startup/stage" className="fm-btn fm-btn--ghost">
                    Stage overview
                  </Link>
                </div>
              )
            }
          />

          {pendingRequest && (
            <div style={{ marginBottom: 16 }}>
              <Banner>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                  <span>
                    Waiting for mentor approval to move from{' '}
                    <strong>{STAGE_LABEL[pendingRequest.from_stage] || pendingRequest.from_stage}</strong> to{' '}
                    <strong>{STAGE_LABEL[pendingRequest.to_stage] || pendingRequest.to_stage}</strong>.
                    {pendingRequest.reason ? ` Reason: "${pendingRequest.reason}"` : ''}
                  </span>
                  {canChangeStage && (
                    <Button variant="sm" loading={cancellingReq} onClick={cancelPendingRequest}>
                      Cancel request
                    </Button>
                  )}
                </div>
              </Banner>
            </div>
          )}

          {isViewingOtherStage && storedStageObj && (
            <div style={{ marginBottom: 16 }}>
              <Banner>
                Viewing <strong>{current.title}</strong> ({upcoming(idx) ? 'upcoming stage' : 'earlier stage'}). Your startup is currently in <strong>{storedStageObj.title}</strong>. Changes to tools here are saved under {current.title}.
              </Banner>
            </div>
          )}

          {/* Hero Row (2:1) */}
          <div className="fm-row">
            <Card variant="hero" style={{ flex: '2 1 520px', display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#BFD8CB' }}>
                      {isOverview ? 'Current stage' : 'Stage toolkit'}
                    </div>
                    {summary?.stage_verification && (
                      <Badge variant={summary.stage_verification === 'self_reported' ? 'warn' : 'soft'}>
                        {VERIFICATION_LABEL[summary.stage_verification] || summary.stage_verification}
                      </Badge>
                    )}
                  </div>
                  <h2 className="fm-display" style={{ margin: '6px 0 0', fontSize: 34, lineHeight: 1.1 }}>
                    {current.title}: {current.focus}
                  </h2>
                  <p style={{ margin: '8px 0 0', color: '#DCEBE3', fontSize: 14 }}>{current.goal}</p>
                </div>
                {isOverview && (
                  <Link href={paths[idx]} className="fm-btn fm-btn--light" style={{ color: 'var(--fm-green-deep)' }}>
                    Open {current.title} toolkit
                    <Icon name="next" size={16} />
                  </Link>
                )}
              </div>

              <ProgressBar value={progressPct} label="Exit criteria progress" />

              <StageStepper
                steps={STAGE_STEPS}
                currentIndex={storedIdx >= 0 ? storedIdx : 0}
              />
            </Card>

            <Card variant="lg" style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
              <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                Readiness score
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                <ProgressRing
                  value={summary?.readiness_pct ?? 0}
                  label={summary?.readiness_pct == null ? '—' : `${summary.readiness_pct}`}
                  sublabel="out of 100"
                  size={128}
                  strokeWidth={12}
                />
                <div style={{ fontSize: 13, color: 'var(--fm-muted)' }}>
                  <div style={{ fontWeight: 600, color: 'var(--fm-ink)' }}>
                    {summary?.readiness_pct == null ? 'Not assessed yet' : 'Readiness items signed off'}
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-muted)' }}>
                    Overall investor &amp; platform readiness (separate from stage exit criteria).
                  </p>
                  <Link href="/startup/readiness" className="fm-link" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 8 }}>
                    View breakdown
                    <Icon name="next" size={14} />
                  </Link>
                </div>
              </div>
            </Card>
          </div>

          {/* 3 Stat Cards on Overview */}
          {isOverview && (
            <div className="fm-row">
              <div style={{ flex: '1 1 220px' }}>
                <StatCard
                  label="Criteria approved"
                  icon="done"
                  value={totalCriteria > 0 ? `${doneCount} / ${totalCriteria}` : undefined}
                  hint={totalCriteria > 0 ? `${progressPct}% complete` : undefined}
                  actionLabel={totalCriteria === 0 ? 'Open toolkit' : undefined}
                  actionHref={totalCriteria === 0 ? paths[idx] : undefined}
                />
              </div>
              <div style={{ flex: '1 1 220px' }}>
                <StatCard
                  label="Tools available"
                  icon="stageToolkit"
                  value={toolsPhase === 'ready' ? tools.length : undefined}
                  hint="Available in this stage"
                />
              </div>
              <div style={{ flex: '1 1 220px' }}>
                <StatCard
                  label="Profile last updated"
                  icon="calendar"
                  value={updatedLabel}
                  actionLabel="Update profile"
                  actionHref="/startup/profile"
                />
              </div>
            </div>
          )}

          {/* Content Row (1.5:1) */}
          <div className="fm-row" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: '1.5 1 520px', display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
              {/* Exit Criteria */}
              <Card>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                  <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                    {current.id === 'mature' && !isOverview ? 'Growth readiness' : `Exit criteria for ${current.title}`}
                  </h2>
                  {criteriaPhase === 'ready' && totalCriteria > 0 && (
                    <Badge variant="soft">
                      {doneCount} of {totalCriteria} approved
                    </Badge>
                  )}
                </div>

                {criteriaPhase === 'loading' ? (
                  <SkeletonTable rows={4} />
                ) : criteriaPhase === 'error' ? (
                  <Card variant="warn" role="alert">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <span>Could not load the exit criteria.</span>
                      <Button variant="dark" onClick={() => org && loadCriteria(org.id, pageApiStage)}>Retry</Button>
                    </div>
                  </Card>
                ) : totalCriteria === 0 ? (
                  <EmptyState
                    icon="tasks"
                    title="No exit criteria published yet"
                    description="Exit criteria for this stage will appear here once published."
                    actionLabel="Open readiness"
                    actionHref="/startup/readiness"
                  />
                ) : (
                  <>
                    <ProgressBar value={progressPct} label="Stage exit criteria progress" />
                    <div style={{ marginTop: 14 }}>
                      {criteria.map((c) => {
                        const isBusy = busyCriterionId === c.criterion_id;
                        return (
                          <div key={c.id || c.criterion_id} className={`fm-check ${c.status === 'signed_off' ? 'fm-check--done' : ''}`.trim()} style={{ alignItems: 'flex-start' }}>
                            <span className="fm-check__box" aria-hidden="true" style={{ marginTop: 2 }}>
                              {c.status === 'signed_off' && <Icon name="done" size={13} />}
                            </span>
                            <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                <div style={{ fontWeight: 500 }}>{c.title}</div>
                                <Badge variant={criterionBadgeVariant(c.status)}>
                                  {CRITERION_LABEL[c.status] || c.status}
                                </Badge>
                              </div>
                              {c.description && (
                                <div style={{ fontSize: 12, color: 'var(--fm-muted)', marginTop: 2 }}>{c.description}</div>
                              )}
                              {c.evidence && (
                                <div style={{ fontSize: 12, marginTop: 6, color: 'var(--fm-ink)' }}>
                                  <strong>Evidence:</strong> {c.evidence}
                                </div>
                              )}
                              {c.evidence_file_id && (
                                <div style={{ marginTop: 6 }}>
                                  <button
                                    type="button"
                                    onClick={() => openDocument(c.evidence_file_id)}
                                    className="fm-btn fm-btn--ghost"
                                    style={{ minHeight: 28, padding: '0 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                                  >
                                    <Icon name="openElsewhere" size={12} />
                                    <span>{c.evidence_file_name || 'View attached document'}</span>
                                  </button>
                                </div>
                              )}
                              {c.status === 'rejected' && c.notes && (
                                <div style={{ fontSize: 12, marginTop: 6, color: 'var(--fm-amber-ink)' }}>
                                  Changes requested: {c.notes}
                                </div>
                              )}
                              {c.status === 'signed_off' && (
                                <div style={{ fontSize: 12, marginTop: 6, fontWeight: 600, color: 'var(--fm-green)' }}>
                                  Approved{c.signed_off_by_name ? ` by ${c.signed_off_by_name}` : ''}
                                  {c.signed_off_at
                                    ? ` · ${new Date(c.signed_off_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`
                                    : ''}
                                </div>
                              )}
                              {canEdit && (c.status === 'not_started' || c.status === 'in_progress' || c.status === 'rejected') && (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                                  <Button
                                    variant="ghost"
                                    disabled={isBusy}
                                    onClick={() => openCriterionEvidence(c)}
                                    style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}
                                  >
                                    {c.evidence ? 'Edit evidence' : 'Add evidence'}
                                  </Button>
                                  {(c.status === 'in_progress' || c.status === 'rejected') && (
                                    <Button
                                      variant="primary"
                                      loading={isBusy}
                                      onClick={() => submitCriterion(c)}
                                      style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}
                                    >
                                      Submit for review
                                    </Button>
                                  )}
                                </div>
                              )}
                              {canEdit && c.status === 'submitted' && (
                                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}>
                                  <span style={{ fontSize: 12, color: 'var(--fm-amber-ink)', fontWeight: 600 }}>
                                    Waiting for mentor or platform review.
                                  </span>
                                  <Button variant="sm" loading={isBusy} onClick={() => withdrawCriterion(c)}>
                                    Withdraw
                                  </Button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                <p style={{ margin: '14px 0 0', fontSize: 12, color: 'var(--fm-muted)' }}>
                  Stage exit criteria are tracked separately from your readiness score. Active mentors and platform admins can review submitted criteria.
                </p>
              </Card>

              {/* Tools */}
              <Card>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
                  <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                    {isOverview ? 'Tools for this stage' : `Tools for ${current.title}`}
                  </h2>
                  {isOverview ? (
                    <Link href={paths[idx]} className="fm-link" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13 }}>
                      Open full toolkit
                      <Icon name="next" size={14} />
                    </Link>
                  ) : (
                    toolsPhase === 'ready' && <Badge variant="neutral">{tools.length} tools</Badge>
                  )}
                </div>

                {toolsPhase === 'loading' ? (
                  <SkeletonCard lines={4} />
                ) : toolsPhase === 'error' ? (
                  <Card variant="warn" role="alert">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <span>Could not load the tools.</span>
                      <Button variant="dark" onClick={() => org && loadTools(org.id, pageApiStage)}>Retry</Button>
                    </div>
                  </Card>
                ) : tools.length === 0 ? (
                  <EmptyState
                    icon="stageToolkit"
                    title="No tools published yet"
                    description="Workspace tools for this stage will appear here once configured."
                  />
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 12 }}>
                    {tools.map((t) => {
                      const iconName = TOOL_ICON_NAME[t.tool_key] || 'tasks';
                      const workspaceLink = TOOL_WORKSPACE_LINK[t.tool_key];
                      return (
                        <Card key={t.tool_key} style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                            <span className="fm-stat__icon">
                              <Icon name={iconName} size={18} />
                            </span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 14 }}>{t.name}</div>
                              <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fm-muted)' }}>
                                {t.description}
                              </p>
                            </div>
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 'auto' }}>
                            <Badge variant={t.status === 'done' ? 'soft' : 'neutral'}>
                              {TOOL_STATUS_LABEL[t.status] || t.status}
                              {t.progress > 0 ? ` · ${t.progress}%` : ''}
                            </Badge>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              {workspaceLink && (
                                <Link href={workspaceLink.href} className="fm-btn fm-btn--ghost fm-btn--sm">
                                  {workspaceLink.label}
                                </Link>
                              )}
                              <Button variant="sm" onClick={() => openTool(t)}>
                                Track progress
                              </Button>
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </Card>

              {/* Stage Journey */}
              <Card>
                <h2 className="fm-display" style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700 }}>
                  Stage journey
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                  {stages.map((s, i) => {
                    const isSelected = selectedStageId === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => selectStagePanel(s.id)}
                        style={{
                          textAlign: 'left',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                          padding: 16,
                          borderRadius: 16,
                          border: isSelected
                            ? '2px solid var(--fm-green)'
                            : i === storedIdx
                              ? '1px solid var(--fm-green)'
                              : '1px solid var(--fm-border)',
                          background: isSelected || i === storedIdx ? 'var(--fm-green-soft)' : 'var(--fm-surface)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span style={{ fontWeight: 700, fontSize: 13 }}>
                            {i + 1}. {s.title}
                          </span>
                          <Badge variant={completed(i) ? 'soft' : i === storedIdx ? 'warn' : 'neutral'}>
                            {completed(i) ? 'Earlier' : i === storedIdx ? 'Current' : 'Upcoming'}
                          </Badge>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--fm-muted)' }}>{s.focus}</div>
                        <div style={{ fontSize: 12, fontWeight: 500, marginTop: 'auto' }}>{s.goal}</div>
                      </button>
                    );
                  })}
                </div>
              </Card>

              {/* Stage History */}
              <Card>
                <h2 className="fm-display" style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700 }}>
                  Stage history
                </h2>
                {historyPhase === 'loading' ? (
                  <SkeletonCard lines={3} />
                ) : historyPhase === 'error' ? (
                  <Card variant="warn" role="alert">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <span>Could not load the stage history.</span>
                      <Button variant="dark" onClick={() => org && loadHistory(org.id)}>Retry</Button>
                    </div>
                  </Card>
                ) : history.length === 0 ? (
                  <EmptyState
                    icon="calendar"
                    title="No stage changes yet"
                    description="Your history will appear here as your startup progresses through stages."
                  />
                ) : (
                  <div>
                    {history.map((h) => (
                      <div key={h.id} className="fm-check" style={{ alignItems: 'flex-start' }}>
                        <span className="fm-stat__icon">
                          <Icon name="done" size={16} />
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontWeight: 600, fontSize: 13 }}>
                              {h.from_stage
                                ? `${STAGE_LABEL[h.from_stage] || h.from_stage} → ${STAGE_LABEL[h.to_stage] || h.to_stage}`
                                : `Started at ${STAGE_LABEL[h.to_stage] || h.to_stage}`}
                            </span>
                            {h.verification_status && (
                              <Badge variant={h.verification_status === 'self_reported' ? 'neutral' : 'soft'}>
                                {VERIFICATION_LABEL[h.verification_status] || h.verification_status}
                              </Badge>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--fm-muted)', marginTop: 2 }}>
                            {new Date(h.changed_at).toLocaleDateString('en-GB', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                            {h.changed_by_name ? ` · by ${h.changed_by_name}` : ''}
                            {h.approved_by_name ? ` · approved by ${h.approved_by_name}` : ''}
                            {h.note ? ` · ${h.note}` : ''}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            {/* Right Column */}
            <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)', position: 'sticky', top: 20 }}>
              {selectedStageId && (() => {
                const selIdx = stages.findIndex((s) => s.id === selectedStageId);
                const selStage = stages[selIdx];
                if (!selStage) return null;
                return (
                  <Card>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
                      <div>
                        <div className="fm-eyebrow">Stage details</div>
                        <h2 className="fm-display" style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 700 }}>
                          {selIdx + 1}. {selStage.title}
                        </h2>
                      </div>
                      <Button variant="ghost" onClick={() => setSelectedStageId(null)} style={{ minHeight: 30, padding: '0 8px' }}>
                        ×
                      </Button>
                    </div>
                    <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--fm-muted)' }}>
                      {selStage.focus}. {selStage.goal}
                    </p>
                    {panelLoading ? (
                      <SkeletonCard lines={3} />
                    ) : (
                      <>
                        <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
                          Exit criteria ({panelCriteria.filter((c) => c.status === 'signed_off').length}/{panelCriteria.length})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                          {panelCriteria.map((pc) => {
                            const isBusy = busyCriterionId === pc.criterion_id;
                            return (
                              <div
                                key={pc.criterion_id}
                                style={{
                                  padding: 10,
                                  borderRadius: 10,
                                  border: '1px solid var(--fm-border)',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 6,
                                  fontSize: 12,
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                                  <span style={{ flex: 1, minWidth: 0, fontWeight: 500 }}>{pc.title}</span>
                                  <Badge variant={criterionBadgeVariant(pc.status)}>
                                    {CRITERION_LABEL[pc.status] || pc.status}
                                  </Badge>
                                </div>
                                {canEdit && (pc.status === 'not_started' || pc.status === 'in_progress' || pc.status === 'rejected') && (
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                    <Button
                                      variant="ghost"
                                      disabled={isBusy}
                                      onClick={() => openCriterionEvidence(pc)}
                                      style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }}
                                    >
                                      {pc.evidence || pc.evidence_file_id ? 'Edit evidence' : 'Add evidence'}
                                    </Button>
                                    {(pc.status === 'in_progress' || pc.status === 'rejected') && (
                                      <Button
                                        variant="primary"
                                        loading={isBusy}
                                        onClick={() => submitCriterion(pc)}
                                        style={{ minHeight: 28, padding: '0 8px', fontSize: 11 }}
                                      >
                                        Submit
                                      </Button>
                                    )}
                                  </div>
                                )}
                                {canEdit && pc.status === 'submitted' && (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <span style={{ fontSize: 11, color: 'var(--fm-amber-ink)' }}>In review</span>
                                    <Button variant="sm" loading={isBusy} onClick={() => withdrawCriterion(pc)}>
                                      Withdraw
                                    </Button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {panelTools.length > 0 && (
                          <>
                            <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
                              Tools ({panelTools.length})
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                              {panelTools.map((pt) => (
                                <Badge key={pt.tool_key} variant={pt.status === 'done' ? 'soft' : 'neutral'}>
                                  {pt.name}
                                </Badge>
                              ))}
                            </div>
                          </>
                        )}
                      </>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <Link href={paths[selIdx]} className="fm-btn fm-btn--primary" style={{ color: '#fff', fontSize: 12, minHeight: 34, padding: '0 12px' }}>
                        Open {selStage.title} toolkit
                      </Link>
                      {canChangeStage && !pendingRequest && selStage.id !== storedUrlId && (
                        <Button variant="ghost" onClick={() => openStageModal(selStage.id)} style={{ fontSize: 12, minHeight: 34, padding: '0 12px' }}>
                          {hasActiveMentor ? 'Request this stage' : 'Set as current'}
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })()}
              <Card variant="soft">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                  <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                    Your mentor
                  </h2>
                  {mentorLoaded && mentorInfo && (
                    <Badge variant={mentorInfo.status === 'active' ? 'soft' : 'warn'}>
                      {mentorInfo.status === 'active' ? 'Active' : 'Paused'}
                    </Badge>
                  )}
                </div>
                {mentorInfo ? (
                  <>
                    <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--fm-muted)' }}>
                      {mentorInfo.status === 'active'
                        ? `Working with ${mentorInfo.mentor_name || 'your mentor'}. Share your stage progress and notes before your next session.`
                        : `${mentorInfo.mentor_name || 'Your mentor'} accepted your request. Sign your agreement to activate the mentorship.`}
                    </p>
                    <Link
                      href={
                        mentorInfo.status === 'active'
                          ? `/startup/mentors/${mentorInfo.id}`
                          : `/startup/mentors/${mentorInfo.id}/billing`
                      }
                      className="fm-btn fm-btn--primary"
                      style={{ width: '100%', color: '#fff' }}
                    >
                      <Icon name="mentor" size={16} />
                      {mentorInfo.status === 'active' ? 'Open mentorship' : 'Review agreement'}
                    </Link>
                  </>
                ) : (
                  <>
                    <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--fm-muted)' }}>
                      Find a mentor from the mentors workspace to get feedback on your stage progress.
                    </p>
                    <Link href="/startup/mentors" className="fm-btn fm-btn--primary" style={{ width: '100%', color: '#fff' }}>
                      <Icon name="mentor" size={16} />
                      Find a mentor
                    </Link>
                  </>
                )}
              </Card>

              <Card>
                <h2 className="fm-display" style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700 }}>
                  Related workspaces
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {(STAGE_RESOURCES[current.id] || []).map((r) => (
                    <Link
                      key={r.label}
                      href={r.href}
                      className="fm-btn fm-btn--ghost"
                      style={{ justifyContent: 'space-between', width: '100%', padding: '0 14px', fontSize: 13 }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <Icon name="documents" size={15} />
                        {r.label}
                      </span>
                      <Icon name="next" size={14} />
                    </Link>
                  ))}
                </div>
                <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--fm-muted)' }}>
                  Playbooks and downloadable templates for each stage are coming soon.
                </p>
              </Card>
            </div>
          </div>

          {/* Tool Modal */}
          <Modal
            open={Boolean(tool)}
            onOpenChange={(open) => {
              if (!open) setTool(null);
            }}
            title={tool?.name || 'Tool'}
            description={tool ? `${current.title} toolkit · ${TOOL_STATUS_LABEL[tool.status] || tool.status}` : undefined}
            footer={
              <>
                {tool && TOOL_WORKSPACE_LINK[tool.tool_key] && (
                  <Link href={TOOL_WORKSPACE_LINK[tool.tool_key].href} className="fm-btn fm-btn--ghost">
                    {TOOL_WORKSPACE_LINK[tool.tool_key].label}
                  </Link>
                )}
                <Button variant="ghost" onClick={() => setTool(null)}>Close</Button>
                {canEdit && (
                  <Button variant="dark" onClick={saveTool} loading={savingTool}>
                    {savingTool ? 'Saving…' : 'Save tool'}
                  </Button>
                )}
              </>
            }
          >
            {tool && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>
                  {tool.description} Use this workspace to make progress and attach evidence to your stage criteria.
                </p>

                {toolError && <Banner>{toolError}</Banner>}

                {!canEdit && (
                  <Banner>Read-only: your workspace role cannot edit tool progress.</Banner>
                )}

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                  Status
                  <select
                    value={toolStatus}
                    onChange={(e) => handleToolStatusChange(e.target.value)}
                    disabled={!canEdit || savingTool}
                    style={{ height: 44, borderRadius: 12, border: '1px solid var(--fm-border)', padding: '0 12px', fontWeight: 400 }}
                  >
                    <option value="not_started">Not started</option>
                    <option value="in_progress">In progress</option>
                    <option value="done">Complete</option>
                  </select>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                  Progress · {toolProgress}%
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={toolProgress}
                    onChange={(e) => handleToolProgressChange(Number(e.target.value))}
                    disabled={!canEdit || savingTool}
                  />
                  <small style={{ color: 'var(--fm-muted)', fontWeight: 400 }}>
                    {toolStatus === 'done'
                      ? 'Completed tools are stored at 100%.'
                      : toolStatus === 'not_started'
                      ? 'Not-started tools are stored at 0%.'
                      : 'Drag to record how far along this tool is.'}
                  </small>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                  Workspace notes
                  <textarea
                    value={toolNotes}
                    onChange={(e) => setToolNotes(e.target.value)}
                    rows={5}
                    disabled={!canEdit || savingTool}
                    maxLength={2000}
                    placeholder="Capture your team's progress, decisions or next steps…"
                    style={{ borderRadius: 12, border: '1px solid var(--fm-border)', padding: 12, fontWeight: 400 }}
                  />
                  <small style={{ color: 'var(--fm-muted)', fontWeight: 400 }}>
                    Saved with the tool · {toolNotes.length} of 2000 characters
                  </small>
                </label>
              </div>
            )}
          </Modal>

          {/* Exit Criterion Evidence Modal */}
          <Modal
            open={Boolean(evidenceCriterion)}
            onOpenChange={(open) => {
              if (!open) setEvidenceCriterion(null);
            }}
            title={evidenceCriterion?.title || 'Add evidence'}
            description="Describe the evidence for this exit criterion so your mentor or a platform admin can review it."
            footer={
              <>
                <Button variant="ghost" onClick={() => setEvidenceCriterion(null)}>Cancel</Button>
                <Button
                  variant="dark"
                  onClick={saveCriterionEvidence}
                  loading={Boolean(evidenceCriterion && busyCriterionId === evidenceCriterion.criterion_id)}
                >
                  Save evidence
                </Button>
              </>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                Evidence
                <textarea
                  value={evidenceDraft}
                  onChange={(e) => setEvidenceDraft(e.target.value)}
                  rows={4}
                  maxLength={2000}
                  placeholder="Share links, summary metrics, interview findings, or where the proof lives…"
                  style={{ borderRadius: 12, border: '1px solid var(--fm-border)', padding: 12, fontWeight: 400 }}
                />
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                <label
                  className="fm-btn fm-btn--ghost"
                  style={{ minHeight: 34, padding: '0 12px', fontSize: 12, cursor: uploadingFile ? 'wait' : 'pointer' }}
                >
                  <Icon name="documents" size={14} />
                  <span>{uploadingFile ? 'Uploading…' : evidenceFileId ? 'Replace document' : 'Attach document'}</span>
                  <input
                    type="file"
                    hidden
                    disabled={uploadingFile}
                    accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
                    onChange={(e) => {
                      handleEvidenceFileUpload(e.target.files?.[0] || null);
                      e.target.value = '';
                    }}
                  />
                </label>
                {evidenceFileId && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                    <strong>{evidenceFileName || 'Attached document'}</strong>
                    <button
                      type="button"
                      className="fm-link"
                      style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', fontSize: 12 }}
                      onClick={() => openDocument(evidenceFileId)}
                    >
                      View
                    </button>
                    <button
                      type="button"
                      className="fm-link"
                      style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', fontSize: 12, color: 'var(--fm-amber-ink)' }}
                      onClick={() => {
                        setEvidenceFileId(null);
                        setEvidenceFileName(null);
                      }}
                    >
                      Remove
                    </button>
                  </span>
                )}
              </div>
              {evidenceError && (
                <span style={{ color: 'var(--fm-amber-ink)', fontSize: 12, fontWeight: 500 }}>
                  {evidenceError}
                </span>
              )}
            </div>
          </Modal>

          {/* Move / Change Stage Modal */}
          <Modal
            open={request}
            onOpenChange={setRequest}
            title={
              targetStageObj
                ? hasActiveMentor
                  ? `Request move to ${targetStageObj.title}`
                  : `Change stage to ${targetStageObj.title}`
                : 'Change stage'
            }
            description={
              hasActiveMentor
                ? 'Your active mentor will be notified to approve this stage move. Once approved, your stage becomes Verified.'
                : 'No active mentor is assigned, so this update takes effect immediately as Self-reported. Existing readiness sign-offs are never deleted.'
            }
            footer={
              <>
                <Button variant="ghost" onClick={() => setRequest(false)}>Cancel</Button>
                <Button
                  variant="dark"
                  onClick={confirmStageChange}
                  loading={savingStage}
                  disabled={!targetStageObj || targetStageObj.id === storedUrlId || blockedByIncomplete}
                >
                  {savingStage
                    ? 'Submitting…'
                    : hasActiveMentor
                      ? 'Send for mentor approval'
                      : targetStageObj
                        ? `Move to ${targetStageObj.title}`
                        : 'Update stage'}
                </Button>
              </>
            }
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                Target stage
                <select
                  value={targetStageId}
                  onChange={(e) => setTargetStageId(e.target.value)}
                  disabled={savingStage}
                  style={{ height: 44, borderRadius: 12, border: '1px solid var(--fm-border)', padding: '0 12px', fontWeight: 400 }}
                >
                  {stages
                    .filter((s) => s.id !== storedUrlId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} — {s.focus}
                      </option>
                    ))}
                </select>
              </label>

              {blockedByIncomplete && (
                <Banner>
                  Complete all <strong>{totalCriteria}</strong> exit criteria for your current stage before sending this request for mentor approval ({doneCount} of {totalCriteria} approved).
                </Banner>
              )}

              {needsReason && (
                <Banner>
                  {doneCount} of {totalCriteria} exit criteria are approved for your current stage. A reason (at least 10 characters) is required to move forward.
                </Banner>
              )}

              {stageError && <Banner>{stageError}</Banner>}

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                Reason {needsReason ? '(required, min 10 chars)' : '(optional)'}
                <textarea
                  value={stageReason}
                  onChange={(e) => setStageReason(e.target.value)}
                  rows={3}
                  maxLength={500}
                  placeholder="What changed that makes this stage the right one?"
                  style={{ borderRadius: 12, border: '1px solid var(--fm-border)', padding: 12, fontWeight: 400 }}
                />
                <small style={{ color: 'var(--fm-muted)', fontWeight: 400 }}>
                  Saved with the stage history · {stageReason.length} of 500 characters
                </small>
              </label>
            </div>
          </Modal>
        </>
      )}
    </AppShell>
  );
}

export default function StagePage(props: { stage: string }) {
  return (
    <ToastProvider>
      <StagePageInner {...props} />
    </ToastProvider>
  );
}
