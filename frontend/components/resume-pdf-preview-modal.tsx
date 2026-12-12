'use client';

import React, { useState } from 'react';
import { Button, Icon, Modal } from '@/components/ui/index';
import { api } from '@/lib/api/client';
import {
  downloadResumePdf,
  resolveResumeContact,
  type PrintableResume,
  type ResumeContactFallback,
} from '@/lib/resume-pdf';

function formatDateRange(
  start?: string | null,
  end?: string | null,
  isCurrent?: boolean
): string {
  const s = (start || '').trim();
  const e = isCurrent ? 'Present' : (end || '').trim();
  if (s && e) return `${s} – ${e}`;
  return s || e || '';
}

function formatYearRange(
  start?: string | number | null,
  end?: string | number | null
): string {
  const s = start != null ? String(start).trim() : '';
  const e = end != null ? String(end).trim() : '';
  if (s && e) return `${s} – ${e}`;
  return s || e || '';
}

export function ResumeDocumentSheet({
  resume,
  fallbackContact,
}: {
  resume: PrintableResume;
  fallbackContact?: ResumeContactFallback;
}) {
  const contact = resolveResumeContact(resume, fallbackContact);
  const contactItems = [
    contact.email,
    contact.phone,
    contact.location,
    contact.linkedin,
    contact.github,
    contact.website,
  ].filter(Boolean);

  const experiences = Array.isArray(resume.experiences) ? resume.experiences : [];
  const education = Array.isArray(resume.education) ? resume.education : [];
  const skills = Array.isArray(resume.skills)
    ? resume.skills.map((s) => (typeof s === 'string' ? s : s.name)).filter(Boolean)
    : [];

  return (
    <>
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          .fm-resume-print-sheet,
          .fm-resume-print-sheet * {
            visibility: visible !important;
          }
          .fm-resume-print-sheet {
            position: fixed !important;
            inset: 0 !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 24px 32px !important;
            border: 0 !important;
            box-shadow: none !important;
            background: #ffffff !important;
          }
        }
      `}</style>
      <div
        className="fm-resume-print-sheet"
        style={{
          background: '#FFFFFF',
          color: '#111827',
          border: '1px solid var(--fm-border)',
          borderRadius: 'var(--fm-r-sm)',
          padding: '36px 40px',
          fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
          lineHeight: 1.5,
          fontSize: 13,
          maxWidth: 780,
          margin: '0 auto',
          overflowWrap: 'anywhere',
        }}
      >
        {/* Header */}
        <header
          style={{
            borderBottom: '2px solid #1F3D33',
            paddingBottom: 14,
            marginBottom: 18,
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: 24,
              fontWeight: 800,
              letterSpacing: '-0.02em',
              color: '#111827',
            }}
          >
            {contact.fullName}
          </h2>
          {resume.target_role && (
            <div style={{ marginTop: 2, fontSize: 14, fontWeight: 500, color: '#4B5563' }}>
              {resume.target_role}
            </div>
          )}
          {contactItems.length > 0 && (
            <div
              style={{
                marginTop: 8,
                fontSize: 12,
                color: '#4B5563',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '4px 12px',
              }}
            >
              {contactItems.map((item, idx) => (
                <span key={`${item}-${idx}`}>{item}</span>
              ))}
            </div>
          )}
        </header>

        {/* Professional Summary */}
        {resume.summary && resume.summary.trim() && (
          <section style={{ marginBottom: 18 }}>
            <h3
              style={{
                margin: '0 0 6px',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#1F3D33',
                borderBottom: '1px solid #E5E7EB',
                paddingBottom: 4,
              }}
            >
              Professional Summary
            </h3>
            <p style={{ margin: 0, color: '#1F2937', whiteSpace: 'pre-wrap' }}>
              {resume.summary.trim()}
            </p>
          </section>
        )}

        {/* Work Experience */}
        {experiences.length > 0 && (
          <section style={{ marginBottom: 18 }}>
            <h3
              style={{
                margin: '0 0 8px',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#1F3D33',
                borderBottom: '1px solid #E5E7EB',
                paddingBottom: 4,
              }}
            >
              Work Experience
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {experiences.map((exp, idx) => {
                const dateRange = formatDateRange(exp.start_date, exp.end_date, exp.is_current);
                const meta = [dateRange, exp.location].filter(Boolean).join(' · ');
                const bullets = Array.isArray(exp.bullets)
                  ? exp.bullets.filter((b) => b && b.trim())
                  : [];
                return (
                  <div key={`${exp.company}-${idx}`}>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        gap: 8,
                        alignItems: 'baseline',
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: '#111827' }}>
                        {[exp.job_title, exp.company].filter(Boolean).join(' — ')}
                      </div>
                      {meta && (
                        <div style={{ fontSize: 12, color: '#6B7280' }}>{meta}</div>
                      )}
                    </div>
                    {bullets.length > 0 && (
                      <ul
                        style={{
                          margin: '4px 0 0',
                          paddingLeft: 18,
                          color: '#1F2937',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                        }}
                      >
                        {bullets.map((bullet, bIdx) => (
                          <li key={bIdx}>{bullet.trim()}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Education */}
        {education.length > 0 && (
          <section style={{ marginBottom: 18 }}>
            <h3
              style={{
                margin: '0 0 8px',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#1F3D33',
                borderBottom: '1px solid #E5E7EB',
                paddingBottom: 4,
              }}
            >
              Education
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {education.map((edu, idx) => {
                const yearRange = formatYearRange(edu.start_year, edu.end_year);
                const degreeLine = [edu.degree, edu.field_of_study].filter(Boolean).join(', ');
                const instLine = [edu.institution, edu.grade ? `Grade: ${edu.grade}` : '']
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <div key={`${edu.institution}-${idx}`}>
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        gap: 8,
                        alignItems: 'baseline',
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: '#111827' }}>
                        {degreeLine || 'Degree'}
                      </div>
                      {yearRange && (
                        <div style={{ fontSize: 12, color: '#6B7280' }}>{yearRange}</div>
                      )}
                    </div>
                    {instLine && (
                      <div style={{ fontSize: 12.5, color: '#4B5563', marginTop: 2 }}>
                        {instLine}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Skills */}
        {skills.length > 0 && (
          <section>
            <h3
              style={{
                margin: '0 0 6px',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#1F3D33',
                borderBottom: '1px solid #E5E7EB',
                paddingBottom: 4,
              }}
            >
              Skills
            </h3>
            <p style={{ margin: 0, color: '#1F2937' }}>{skills.join(' · ')}</p>
          </section>
        )}

        {!resume.summary &&
          experiences.length === 0 &&
          education.length === 0 &&
          skills.length === 0 && (
            <p style={{ margin: 0, color: '#6B7280', textAlign: 'center', padding: '24px 0' }}>
              No resume sections added yet.
            </p>
          )}
      </div>
    </>
  );
}

export interface ResumePdfPreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resume: PrintableResume | null;
  fallbackContact?: ResumeContactFallback;
}

export function ResumePdfPreviewModal({
  open,
  onOpenChange,
  resume,
  fallbackContact,
}: ResumePdfPreviewModalProps) {
  const [sharing, setSharing] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);

  const handleShare = async () => {
    if (!resume?.id) return;
    setSharing(true);
    setShareFeedback(null);
    setShareError(null);
    try {
      const res = await api.resumes.share(resume.id);
      const path = res.share_path || `/resumes/share/${res.share_token}`;
      const fullUrl =
        typeof window !== 'undefined' ? `${window.location.origin}${path}` : path;
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(fullUrl);
      }
      setShareFeedback('Share link copied to clipboard.');
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Could not create share link.');
    } finally {
      setSharing(false);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleDownload = () => {
    if (!resume) return;
    downloadResumePdf(resume, fallbackContact);
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setShareFeedback(null);
          setShareError(null);
        }
        onOpenChange(next);
      }}
      title={resume?.title || 'Resume Preview'}
      description={resume?.target_role || 'Print-accurate ATS resume preview'}
      className="!max-w-[860px]"
      footer={
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            width: '100%',
          }}
        >
          <div style={{ fontSize: 12, color: shareError ? '#991B1B' : 'var(--fm-green)' }}>
            {shareError || shareFeedback || ''}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button variant="ghost" className="fm-btn--sm" onClick={() => onOpenChange(false)}>
              <Icon name="close" size={14} />
              Close
            </Button>
            {resume?.id && (
              <Button
                variant="ghost"
                className="fm-btn--sm"
                loading={sharing}
                onClick={handleShare}
              >
                <Icon name="integrations" size={14} />
                Share
              </Button>
            )}
            <Button variant="ghost" className="fm-btn--sm" onClick={handlePrint}>
              <Icon name="documents" size={14} />
              Print
            </Button>
            <Button variant="primary" className="fm-btn--sm" onClick={handleDownload}>
              <Icon name="download" size={14} />
              Download
            </Button>
          </div>
        </div>
      }
    >
      {resume && <ResumeDocumentSheet resume={resume} fallbackContact={fallbackContact} />}
    </Modal>
  );
}
