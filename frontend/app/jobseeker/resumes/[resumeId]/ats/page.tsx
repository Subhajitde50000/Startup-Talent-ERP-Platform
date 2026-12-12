'use client';

import React, { Suspense, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  Icon,
  PageHeader,
  ProgressRing,
  SearchPill,
  Switch,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import {
  api,
  dateLabel,
  errorLabel,
  jobView,
  useCareerResource,
  useCareerSearch,
} from '@/components/career-data';
import type { AtsRunRead, AtsSuggestionItem } from '@/lib/api/client';
import { AtsSkeletonContent } from './loading';

function suggestionText(item: string | AtsSuggestionItem): { title?: string; body: string } {
  if (typeof item === 'string') return { body: item };
  const body = item.message || item.tailored || item.rationale || '';
  return { title: item.section, body };
}

function AtsBreakdownContent() {
  const params = useParams();
  const resumeId = String(params?.resumeId || '');
  const { toast } = useToast();

  // General mode is default; "Scan against job" is OFF by default.
  const [scanAgainstJob, setScanAgainstJob] = useState(false);
  const [jobInputMode, setJobInputMode] = useState<'select' | 'paste'>('select');
  const [jobSearch, setJobSearch] = useState('');
  const debouncedJobSearch = useCareerSearch(jobSearch);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [jobDescription, setJobDescription] = useState('');

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<AtsRunRead | null>(null);

  const resume = useCareerResource(`ats:resume:${resumeId}`, (signal) =>
    api.resumes.get(resumeId, signal)
  );
  const runs = useCareerResource(`ats:runs:${resumeId}`, (signal) =>
    api.resumes.listAtsRuns(resumeId, { limit: 10 }, signal)
  );
  const jobs = useCareerResource(
    `ats:jobs:${debouncedJobSearch}`,
    (signal) =>
      scanAgainstJob && jobInputMode === 'select'
        ? api.careers.jobs(
            { q: debouncedJobSearch.trim() || undefined, limit: 25 },
            true,
            signal
          )
        : Promise.resolve(null)
  );

  const latestRun = activeRun || runs.data?.items?.[0] || null;
  const jobItems = (jobs.data?.items || []).map((j) => ({ raw: j, view: jobView(j) }));

  const handleRunScan = async () => {
    setRunError(null);
    if (scanAgainstJob) {
      if (jobInputMode === 'select' && !selectedJobId) {
        setRunError('Please select a job posting or switch to Paste Description.');
        return;
      }
      if (jobInputMode === 'paste' && !jobDescription.trim()) {
        setRunError('Please paste a job description to scan against.');
        return;
      }
    }

    setRunning(true);
    try {
      const created = await api.resumes.createAtsRun(resumeId, {
        mode: scanAgainstJob ? 'job' : 'general',
        job_id: scanAgainstJob && jobInputMode === 'select' ? selectedJobId : null,
        job_description:
          scanAgainstJob && jobInputMode === 'paste' ? jobDescription.trim() : null,
      });
      setActiveRun(created);
      runs.reload();
      toast({ title: 'ATS scan complete.' });
    } catch (err) {
      setRunError(errorLabel(err));
    } finally {
      setRunning(false);
    }
  };

  if (resume.loading) {
    return <AtsSkeletonContent />;
  }

  if (resume.error || !resume.data) {
    return (
      <div className="space-y-4">
        <Banner
          action={
            <Button variant="ghost" className="fm-btn--sm" onClick={resume.reload}>
              Retry
            </Button>
          }
        >
          <strong>Could not load resume:</strong> {errorLabel(resume.error)}
        </Banner>
        <Link href="/jobseeker/resumes" className="fm-btn fm-btn--ghost">
          Back to Resumes
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Job Seeker', href: '/jobseeker/dashboard' },
          { label: 'Resumes', href: '/jobseeker/resumes' },
          { label: resume.data.title, href: `/jobseeker/resumes/${resumeId}` },
          { label: 'ATS Breakdown' },
        ]}
        title="ATS Breakdown"
        subtitle={`Check ATS compatibility for "${resume.data.title}".`}
        actions={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Link
              href={`/jobseeker/resumes/${resumeId}`}
              className="fm-btn fm-btn--ghost fm-btn--sm"
            >
              <Icon name="edit" size={14} />
              Edit Resume
            </Link>
            <Link
              href={`/jobseeker/resumes/${resumeId}/tailor`}
              className="fm-btn fm-btn--ghost fm-btn--sm"
            >
              <Icon name="readiness" size={14} />
              Tailor Resume
            </Link>
          </div>
        }
      />

      <div className="fm-row" style={{ gap: 16, alignItems: 'flex-start' }}>
        {/* Left column: Scan configuration */}
        <Card style={{ flex: '1 1 340px', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <h2 className="fm-display" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                ATS Scan Mode
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--fm-muted)' }}>
                {scanAgainstJob
                  ? 'Scanning against a specific job posting or description.'
                  : 'General industry-standard ATS scan is selected by default.'}
              </p>
            </div>
            <Badge variant={scanAgainstJob ? 'soft' : 'neutral'}>
              {scanAgainstJob ? 'Job Match' : 'General'}
            </Badge>
          </div>

          <div
            style={{
              marginTop: 16,
              padding: 12,
              borderRadius: 'var(--fm-r-sm)',
              border: '1px solid var(--fm-border)',
              background: 'var(--fm-bg)',
            }}
          >
            <Switch
              label="Scan against job"
              checked={scanAgainstJob}
              onCheckedChange={setScanAgainstJob}
            />
          </div>

          {scanAgainstJob && (
            <div style={{ marginTop: 16 }} className="space-y-4">
              <div style={{ display: 'flex', gap: 8 }}>
                <Button
                  variant={jobInputMode === 'select' ? 'primary' : 'ghost'}
                  className="fm-btn--sm"
                  onClick={() => setJobInputMode('select')}
                >
                  Select Job Posting
                </Button>
                <Button
                  variant={jobInputMode === 'paste' ? 'primary' : 'ghost'}
                  className="fm-btn--sm"
                  onClick={() => setJobInputMode('paste')}
                >
                  Paste Description
                </Button>
              </div>

              {jobInputMode === 'select' ? (
                <div className="space-y-3">
                  <SearchPill
                    value={jobSearch}
                    onChange={(e) => setJobSearch(e.target.value)}
                    placeholder="Search open jobs…"
                    aria-label="Search open jobs"
                  />
                  {jobs.loading ? (
                    <p style={{ fontSize: 13, color: 'var(--fm-muted)' }}>Loading jobs…</p>
                  ) : jobs.error ? (
                    <Banner>{errorLabel(jobs.error)}</Banner>
                  ) : jobItems.length === 0 ? (
                    <p style={{ fontSize: 13, color: 'var(--fm-muted)' }}>
                      No matching job postings found. Try pasting the description instead.
                    </p>
                  ) : (
                    <div
                      style={{
                        maxHeight: 240,
                        overflowY: 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      {jobItems.map(({ raw, view }) => {
                        const selected = selectedJobId === raw.id;
                        return (
                          <label
                            key={raw.id}
                            style={{
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: 10,
                              padding: 10,
                              borderRadius: 'var(--fm-r-sm)',
                              border: `1px solid ${selected ? 'var(--fm-green)' : 'var(--fm-border)'}`,
                              background: selected ? 'var(--fm-green-soft)' : 'var(--fm-surface)',
                              cursor: 'pointer',
                              fontSize: 13,
                            }}
                          >
                            <input
                              type="radio"
                              name="ats-job"
                              checked={selected}
                              onChange={() => setSelectedJobId(raw.id)}
                              style={{ marginTop: 3 }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, color: 'var(--fm-ink)' }}>
                                {view.title}
                              </div>
                              <div style={{ fontSize: 12, color: 'var(--fm-muted)' }}>
                                {view.company?.name || 'Company'}
                                {view.location ? ` · ${view.location}` : ''}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="ats-job-description"
                    style={{
                      display: 'block',
                      fontSize: 12,
                      fontWeight: 600,
                      color: 'var(--fm-muted)',
                      marginBottom: 6,
                    }}
                  >
                    Job Description
                  </label>
                  <textarea
                    id="ats-job-description"
                    rows={6}
                    value={jobDescription}
                    onChange={(e) => setJobDescription(e.target.value)}
                    placeholder="Paste the full job description here…"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 'var(--fm-r-sm)',
                      border: '1px solid var(--fm-border)',
                      background: 'var(--fm-surface)',
                      color: 'var(--fm-ink)',
                      fontSize: 13,
                      resize: 'vertical',
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {runError && (
            <div style={{ marginTop: 14 }}>
              <Banner>{runError}</Banner>
            </div>
          )}

          <div style={{ marginTop: 18 }}>
            <Button
              variant="primary"
              loading={running}
              onClick={handleRunScan}
              style={{ width: '100%' }}
            >
              <Icon name="analytics" size={16} />
              Run ATS Scan
            </Button>
          </div>
        </Card>

        {/* Right column: Score, Keywords, Suggestions */}
        <div style={{ flex: '2 1 480px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!latestRun ? (
            <Card>
              <EmptyState
                icon="analytics"
                title="No ATS scan yet"
                description="Run a General ATS scan or toggle 'Scan against job' to see keyword matches and actionable suggestions."
                actionLabel="Run General ATS Scan"
                onAction={handleRunScan}
              />
            </Card>
          ) : (
            <>
              <Card>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 24,
                  }}
                >
                  <ProgressRing value={latestRun.score ?? 0} label="ATS Score" />
                  <div style={{ flex: '1 1 240px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <h2 className="fm-display" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
                        {(latestRun.score ?? 0) >= 80
                          ? 'Strong ATS readiness'
                          : (latestRun.score ?? 0) >= 60
                            ? 'Good foundation, room to improve'
                            : 'Needs optimization'}
                      </h2>
                      <Badge variant={latestRun.mode === 'job' ? 'soft' : 'neutral'}>
                        {latestRun.mode === 'job' ? 'Job Match' : 'General'}
                      </Badge>
                    </div>
                    <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--fm-muted)' }}>
                      Scanned {dateLabel(latestRun.created_at)}
                    </p>
                  </div>
                </div>
              </Card>

              {latestRun.mode === 'job' && (
                <Card>
                  <h3 className="fm-display" style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700 }}>
                    Keyword Match
                  </h3>
                  <div className="fm-row" style={{ gap: 16 }}>
                    <div style={{ flex: '1 1 220px' }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fm-green)', marginBottom: 8 }}>
                        Matched Keywords ({latestRun.matched_keywords.length})
                      </div>
                      {latestRun.matched_keywords.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>None matched yet.</p>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {latestRun.matched_keywords.map((kw) => (
                            <Badge key={kw} variant="soft">
                              {kw}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                    <div style={{ flex: '1 1 220px' }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fm-amber-ink)', marginBottom: 8 }}>
                        Missing Keywords ({latestRun.missing_keywords.length})
                      </div>
                      {latestRun.missing_keywords.length === 0 ? (
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>No missing keywords detected.</p>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {latestRun.missing_keywords.map((kw) => (
                            <Badge key={kw} variant="warn">
                              {kw}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
              )}

              <Card>
                <h3 className="fm-display" style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700 }}>
                  Actionable Suggestions
                </h3>
                {latestRun.suggestions.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>
                    No issues flagged in this scan.
                  </p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {latestRun.suggestions.map((s, idx) => {
                      const parsed = suggestionText(s);
                      return (
                        <li key={idx} style={{ fontSize: 13.5, color: 'var(--fm-ink)' }}>
                          {parsed.title && <strong>{parsed.title}: </strong>}
                          {parsed.body}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AtsBreakdownPage() {
  return (
    <ToastProvider>
      <AppShell role="jobseeker">
        <Suspense fallback={<AtsSkeletonContent />}>
          <AtsBreakdownContent />
        </Suspense>
      </AppShell>
    </ToastProvider>
  );
}
