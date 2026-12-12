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
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import {
  api,
  errorLabel,
  jobView,
  useCareerResource,
  useCareerSearch,
} from '@/components/career-data';
import type { AtsRunRead, AtsSuggestionItem } from '@/lib/api/client';
import { TailorSkeletonContent } from './loading';

function suggestionText(item: string | AtsSuggestionItem): {
  title?: string;
  body: string;
  recommended?: string;
  section?: string;
} {
  if (typeof item === 'string') return { body: item };
  return {
    title: item.section,
    body: item.message || item.tailored || item.rationale || '',
    recommended: item.tailored || undefined,
    section: item.section,
  };
}

function TailorResumeContent() {
  const params = useParams();
  const resumeId = String(params?.resumeId || '');
  const { toast } = useToast();

  const [jobInputMode, setJobInputMode] = useState<'select' | 'paste'>('select');
  const [jobSearch, setJobSearch] = useState('');
  const debouncedJobSearch = useCareerSearch(jobSearch);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [jobDescription, setJobDescription] = useState('');

  const [tailoring, setTailoring] = useState(false);
  const [applying, setApplying] = useState(false);
  const [tailorError, setTailorError] = useState<string | null>(null);
  const [result, setResult] = useState<AtsRunRead | null>(null);
  const [selectedKeywords, setSelectedKeywords] = useState<string[]>([]);

  const resume = useCareerResource(`tailor:resume:${resumeId}`, (signal) =>
    api.resumes.get(resumeId, signal)
  );
  const jobs = useCareerResource(
    `tailor:jobs:${debouncedJobSearch}`,
    (signal) =>
      jobInputMode === 'select'
        ? api.careers.jobs(
            { q: debouncedJobSearch.trim() || undefined, limit: 25 },
            true,
            signal
          )
        : Promise.resolve(null)
  );

  const jobItems = (jobs.data?.items || []).map((j) => ({ raw: j, view: jobView(j) }));

  const handleTailor = async () => {
    setTailorError(null);
    if (jobInputMode === 'select' && !selectedJobId) {
      setTailorError('Please select a job posting or switch to Paste Description.');
      return;
    }
    if (jobInputMode === 'paste' && !jobDescription.trim()) {
      setTailorError('Please paste a job description.');
      return;
    }

    setTailoring(true);
    try {
      const res = await api.resumes.tailor(resumeId, {
        job_id: jobInputMode === 'select' ? selectedJobId : null,
        job_description: jobInputMode === 'paste' ? jobDescription.trim() : null,
      });
      setResult(res);
      setSelectedKeywords(res.missing_keywords || []);
      toast({ title: 'Tailoring suggestions ready.' });
    } catch (err) {
      setTailorError(errorLabel(err));
    } finally {
      setTailoring(false);
    }
  };

  const toggleKeyword = (kw: string) => {
    setSelectedKeywords((prev) =>
      prev.includes(kw) ? prev.filter((item) => item !== kw) : [...prev, kw]
    );
  };

  const handleApplySkills = async () => {
    if (!resume.data || selectedKeywords.length === 0) return;
    setApplying(true);
    try {
      const existingNames = (resume.data.skills || []).map((s) => s.name);
      const seen = new Set(existingNames.map((n) => n.toLowerCase()));
      const merged = [...existingNames];
      for (const kw of selectedKeywords) {
        if (!seen.has(kw.toLowerCase())) {
          seen.add(kw.toLowerCase());
          merged.push(kw);
        }
      }
      await api.resumes.update(resumeId, {
        skills: merged.map((name, idx) => ({ name, sort_order: idx })),
      });
      resume.reload();
      toast({ title: 'Selected skills added to your resume.' });
    } catch (err) {
      toast({
        variant: 'warn',
        title: 'Could not update resume',
        description: errorLabel(err),
      });
    } finally {
      setApplying(false);
    }
  };

  if (resume.loading) {
    return <TailorSkeletonContent />;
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
          { label: 'Tailor' },
        ]}
        title="Tailor Resume"
        subtitle={`Align "${resume.data.title}" with a specific job posting or description.`}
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
              href={`/jobseeker/resumes/${resumeId}/ats`}
              className="fm-btn fm-btn--ghost fm-btn--sm"
            >
              <Icon name="analytics" size={14} />
              ATS Breakdown
            </Link>
          </div>
        }
      />

      <div className="fm-row" style={{ gap: 16, alignItems: 'flex-start' }}>
        <Card style={{ flex: '1 1 340px', minWidth: 0 }}>
          <h2 className="fm-display" style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 700 }}>
            Target Job
          </h2>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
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
                  No matching jobs found. Try pasting the job description instead.
                </p>
              ) : (
                <div
                  style={{
                    maxHeight: 260,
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
                          name="tailor-job"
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
                htmlFor="tailor-job-description"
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
                id="tailor-job-description"
                rows={7}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the job description you want to tailor this resume for…"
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

          {tailorError && (
            <div style={{ marginTop: 14 }}>
              <Banner>{tailorError}</Banner>
            </div>
          )}

          <div style={{ marginTop: 18 }}>
            <Button
              variant="primary"
              loading={tailoring}
              onClick={handleTailor}
              style={{ width: '100%' }}
            >
              <Icon name="readiness" size={16} />
              Generate Tailoring Suggestions
            </Button>
          </div>
        </Card>

        <div style={{ flex: '2 1 480px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!result ? (
            <Card>
              <EmptyState
                icon="readiness"
                title="Ready to tailor your resume"
                description="Select a job posting or paste a job description on the left to get targeted keyword and content recommendations."
              />
            </Card>
          ) : (
            <>
              <Card>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 24 }}>
                  <ProgressRing value={result.score ?? 0} label="Job Match" />
                  <div style={{ flex: '1 1 240px' }}>
                    <h2 className="fm-display" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
                      Tailoring Review
                    </h2>
                    <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--fm-muted)' }}>
                      {result.matched_keywords.length} matched keywords ·{' '}
                      {result.missing_keywords.length} missing keywords
                    </p>
                  </div>
                </div>
              </Card>

              {result.missing_keywords.length > 0 && (
                <Card>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      marginBottom: 12,
                    }}
                  >
                    <h3 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                      Missing Keywords to Add
                    </h3>
                    <Button
                      variant="primary"
                      className="fm-btn--sm"
                      loading={applying}
                      disabled={selectedKeywords.length === 0}
                      onClick={handleApplySkills}
                    >
                      <Icon name="done" size={14} />
                      Apply Selected Skills ({selectedKeywords.length})
                    </Button>
                  </div>
                  <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--fm-muted)' }}>
                    Select keywords you genuinely have experience with to add them to your resume skills.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {result.missing_keywords.map((kw) => {
                      const checked = selectedKeywords.includes(kw);
                      return (
                        <button
                          key={kw}
                          type="button"
                          onClick={() => toggleKeyword(kw)}
                          className={`fm-badge ${checked ? 'fm-badge--soft' : 'fm-badge--warn'}`}
                          style={{
                            cursor: 'pointer',
                            border: '1px solid var(--fm-border)',
                            padding: '6px 12px',
                          }}
                        >
                          <Icon name={checked ? 'done' : 'add'} size={12} />
                          {kw}
                        </button>
                      );
                    })}
                  </div>
                </Card>
              )}

              <Card>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: 12,
                  }}
                >
                  <h3 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                    Tailoring Suggestions
                  </h3>
                  <Link
                    href={`/jobseeker/resumes/${resumeId}`}
                    className="fm-btn fm-btn--ghost fm-btn--sm"
                  >
                    Open in Editor
                  </Link>
                </div>
                {result.suggestions.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>
                    Your resume is already well-aligned with this job description.
                  </p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {result.suggestions.map((s, idx) => {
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

export default function TailorResumePage() {
  return (
    <ToastProvider>
      <AppShell role="jobseeker">
        <Suspense fallback={<TailorSkeletonContent />}>
          <TailorResumeContent />
        </Suspense>
      </AppShell>
    </ToastProvider>
  );
}
