'use client';

import React, { useState } from 'react';
import {
  Badge,
  Banner,
  Button,
  Card,
  Icon,
  ProgressRing,
  useToast,
} from '@/components/ui/index';
import { errorLabel } from '@/components/career-data';
import {
  aiErrorMessage,
  resumesApi,
  type AtsReport,
  type ResumeMode,
  type TailorResult,
} from '@/lib/api/resumes';

export function AtsPanel({
  resumeId,
  mode,
  targetRole,
  targetCompany,
  jobDescription,
  initialReport,
  onApplyTailoredSummary,
}: {
  resumeId: string;
  mode: ResumeMode;
  targetRole: string;
  targetCompany: string;
  jobDescription: string;
  initialReport?: AtsReport | null;
  onApplyTailoredSummary: (summary: string) => void;
}) {
  const { toast } = useToast();
  const [report, setReport] = useState<AtsReport | null>(initialReport ?? null);
  const [jdInput, setJdInput] = useState(jobDescription);
  const [checking, setChecking] = useState(false);
  const [atsError, setAtsError] = useState<string | null>(null);

  const [tailoring, setTailoring] = useState(false);
  const [tailorError, setTailorError] = useState<string | null>(null);
  const [tailorResult, setTailorResult] = useState<TailorResult | null>(null);

  const handleRunAts = async () => {
    setChecking(true);
    setAtsError(null);
    try {
      const effectiveJd = jdInput.trim() || jobDescription.trim() || null;
      const res = await resumesApi.checkAts(resumeId, effectiveJd);
      setReport(res);
      toast({ title: `ATS check complete (${res.score}%).` });
    } catch (err) {
      setAtsError(errorLabel(err));
    } finally {
      setChecking(false);
    }
  };

  const handleTailor = async () => {
    const effectiveJd = (jdInput.trim() || jobDescription.trim()).trim();
    if (!effectiveJd) {
      setTailorError('Paste a job description first to tailor with AI.');
      return;
    }
    setTailoring(true);
    setTailorError(null);
    try {
      const res = await resumesApi.aiTailor(resumeId, {
        job_description: effectiveJd,
        target_role: targetRole.trim() || null,
        target_company: targetCompany.trim() || null,
      });
      setTailorResult(res);
      toast({ title: 'AI tailoring suggestions ready.' });
    } catch (err) {
      setTailorError(aiErrorMessage(err));
    } finally {
      setTailoring(false);
    }
  };

  return (
    <Card className="space-y-4">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div>
          <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
            ATS Score &amp; Tailoring
          </h2>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--fm-muted)' }}>
            Deterministic ATS check + AI job tailoring ({mode === 'tailored' ? 'Tailored mode' : 'Standard mode'}).
          </p>
        </div>
        {report && <ProgressRing value={report.score} label="ATS" />}
      </div>

      <div>
        <label
          htmlFor="ats-jd-input"
          style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--fm-muted)', marginBottom: 4 }}
        >
          Job Description (optional for ATS, required for AI Tailor)
        </label>
        <textarea
          id="ats-jd-input"
          rows={3}
          value={jdInput}
          onChange={(e) => setJdInput(e.target.value)}
          placeholder="Paste a target job description to check keyword match or tailor with AI…"
          style={{
            width: '100%',
            padding: '8px 12px',
            borderRadius: 'var(--fm-r-sm)',
            border: '1px solid var(--fm-border)',
            background: 'var(--fm-surface)',
            color: 'var(--fm-ink)',
            fontSize: 13,
            resize: 'vertical',
          }}
        />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Button variant="primary" className="fm-btn--sm" loading={checking} onClick={() => void handleRunAts()}>
          <Icon name="analytics" size={14} />
          Run ATS Check
        </Button>
        <Button variant="ghost" className="fm-btn--sm" loading={tailoring} onClick={() => void handleTailor()}>
          <Icon name="readiness" size={14} />
          Tailor with AI
        </Button>
      </div>

      {atsError && <Banner>{atsError}</Banner>}
      {tailorError && <Banner>{tailorError}</Banner>}

      {report && (
        <div className="space-y-3" style={{ borderTop: '1px solid var(--fm-border)', paddingTop: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 12, color: 'var(--fm-muted)' }}>
            <span>Pages: {report.page_count}</span>
            <span>· PDF text: {report.pdf_text_extractable ? 'Extractable' : 'Not extractable'}</span>
            {report.keyword_match_ratio != null && (
              <span>· Keyword match: {Math.round(report.keyword_match_ratio * 100)}%</span>
            )}
          </div>

          {(report.matched_keywords.length > 0 || report.missing_keywords.length > 0) && (
            <div className="space-y-2">
              {report.matched_keywords.length > 0 && (
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--fm-green)', marginBottom: 4 }}>
                    Matched ({report.matched_keywords.length})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {report.matched_keywords.slice(0, 15).map((kw) => (
                      <Badge key={kw} variant="soft">{kw}</Badge>
                    ))}
                  </div>
                </div>
              )}
              {report.missing_keywords.length > 0 && (
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--fm-amber-ink)', marginBottom: 4 }}>
                    Missing ({report.missing_keywords.length})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {report.missing_keywords.slice(0, 15).map((kw) => (
                      <Badge key={kw} variant="warn">{kw}</Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {report.issues.length > 0 && (
            <div className="space-y-1">
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fm-ink)' }}>Issues</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {report.issues.map((issue, i) => (
                  <li key={`${issue.code}-${i}`}>
                    <Badge variant={issue.severity === 'error' ? 'warn' : 'neutral'}>{issue.severity}</Badge>{' '}
                    {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {tailorResult && (
        <div className="space-y-3" style={{ borderTop: '1px solid var(--fm-border)', paddingTop: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--fm-ink)' }}>AI Tailoring Suggestions</div>
          {tailorResult.tailored_summary && (
            <div
              style={{
                padding: 10,
                borderRadius: 'var(--fm-r-sm)',
                border: '1px solid var(--fm-border)',
                background: 'var(--fm-bg)',
                fontSize: 12.5,
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: 4 }}>Suggested Summary</div>
              <p style={{ margin: '0 0 8px' }}>{tailorResult.tailored_summary}</p>
              <Button
                variant="primary"
                className="fm-btn--sm"
                onClick={() => {
                  onApplyTailoredSummary(tailorResult.tailored_summary);
                  toast({ title: 'Tailored summary applied.' });
                }}
              >
                Apply Summary
              </Button>
            </div>
          )}
          {tailorResult.bullet_suggestions.length > 0 && (
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Bullet Suggestions</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>
                {tailorResult.bullet_suggestions.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          {tailorResult.missing_metrics_questions.length > 0 && (
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Questions to Strengthen Impact</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--fm-muted)' }}>
                {tailorResult.missing_metrics_questions.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
