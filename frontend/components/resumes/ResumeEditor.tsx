'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Badge,
  Banner,
  Button,
  Card,
  Icon,
  Modal,
  PageHeader,
  Switch,
  useToast,
} from '@/components/ui/index';
import { errorLabel } from '@/components/career-data';
import {
  aiErrorMessage,
  resumesApi,
  type CertificationItem,
  type EducationItem,
  type EngineResumeContent,
  type ExperienceItem,
  type LanguageItem,
  type ProjectItem,
  type ResumeMode,
  type ResumeRead,
  type SkillGroup,
  type TemplateInfo,
} from '@/lib/api/resumes';
import { AtsPanel } from '@/components/resumes/AtsPanel';
import { CombinedDocumentsModal } from '@/components/resumes/CombinedDocumentsModal';
import { MissingFieldsBanner } from '@/components/resumes/MissingFieldsBanner';
import { ResumeDocumentsArea } from '@/components/resumes/ResumeDocumentsArea';
import { ResumePreview } from '@/components/resumes/ResumePreview';
import { TemplatePicker } from '@/components/resumes/TemplatePicker';
import {
  resumeDocumentsApi,
  type ResumeDocumentItem,
  type ResumeDocumentSection,
} from '@/lib/api/resume-documents';

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 40,
  padding: '8px 12px',
  borderRadius: 'var(--fm-r-sm)',
  border: '1px solid var(--fm-border)',
  background: 'var(--fm-surface)',
  color: 'var(--fm-ink)',
  fontSize: 13.5,
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--fm-muted)',
  marginBottom: 4,
};

export function ResumeEditor({
  initialResume,
  templates,
}: {
  initialResume: ResumeRead;
  templates: TemplateInfo[];
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState(initialResume.title);
  const [mode, setMode] = useState<ResumeMode>(initialResume.mode);
  const [template, setTemplate] = useState(initialResume.template);
  const [targetRole, setTargetRole] = useState(initialResume.target_role || '');
  const [targetCompany, setTargetCompany] = useState(initialResume.target_company || '');
  const [jobDescription, setJobDescription] = useState(initialResume.job_description || '');
  const [isDefault, setIsDefault] = useState(initialResume.is_default);
  const [shareToken, setShareToken] = useState<string | null>(initialResume.share_token || null);
  const [content, setContent] = useState<EngineResumeContent>(initialResume.content);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [previewRevision, setPreviewRevision] = useState(1);
  const [sharing, setSharing] = useState(false);
  const [defaultBusy, setDefaultBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [aiBusyKey, setAiBusyKey] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [documents, setDocuments] = useState<ResumeDocumentItem[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [downloadingDocs, setDownloadingDocs] = useState(false);
  const [docsMenuOpen, setDocsMenuOpen] = useState(false);
  const [combinedModalOpen, setCombinedModalOpen] = useState(false);
  const [pendingEntryRemove, setPendingEntryRemove] = useState<{
    section: 'experience' | 'education' | 'projects' | 'certifications';
    index: number;
    entryId?: string | null;
    docCount: number;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setDocsLoading(true);
    resumeDocumentsApi
      .list(initialResume.id, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setDocuments(res.items || []);
        }
      })
      .catch(() => {
        // non-blocking; individual sections handle errors
      })
      .finally(() => {
        if (!controller.signal.aborted) setDocsLoading(false);
      });
    return () => controller.abort();
  }, [initialResume.id]);

  const docsFor = (section: ResumeDocumentSection, entryId?: string | null) =>
    documents.filter((d) =>
      section === 'skills'
        ? d.section === 'skills'
        : d.section === section && Boolean(entryId) && d.entry_id === entryId
    );

  const performEntryRemove = (
    section: 'experience' | 'education' | 'projects' | 'certifications',
    index: number,
    entryId?: string | null
  ) => {
    setDirty(true);
    setContent((prev) => ({
      ...prev,
      [section]: prev[section].filter((_, i) => i !== index),
    }));
    if (entryId) {
      setDocuments((prev) => prev.filter((d) => !(d.section === section && d.entry_id === entryId)));
    }
  };

  const requestEntryRemove = (
    section: 'experience' | 'education' | 'projects' | 'certifications',
    index: number,
    entryId?: string | null
  ) => {
    const count = docsFor(section, entryId).length;
    if (count > 0) {
      setPendingEntryRemove({ section, index, entryId, docCount: count });
      return;
    }
    performEntryRemove(section, index, entryId);
  };

  const handleDownloadAllDocs = async () => {
    if (documents.length === 0 || downloadingDocs) return;
    setDownloadingDocs(true);
    try {
      const blob = await resumeDocumentsApi.downloadCombinedPdf(initialResume.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName =
        (title || 'resume')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 50) || 'resume';
      a.href = url;
      a.download = `${safeName}-documents.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast({ variant: 'warn', title: 'Combined PDF failed', description: errorLabel(err) });
    } finally {
      setDownloadingDocs(false);
    }
  };

  const updateContact = (patch: Partial<EngineResumeContent['contact']>) => {
    setDirty(true);
    setContent((prev) => ({ ...prev, contact: { ...prev.contact, ...patch } }));
  };

  const handleSave = async (silent = false) => {
    if (!title.trim() || !content.contact.full_name.trim()) {
      setSaveError('Resume title and full name are required.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const cleanedContent: EngineResumeContent = {
        ...content,
        mode,
        target_role: targetRole.trim() || null,
        target_company: targetCompany.trim() || null,
        job_description: jobDescription.trim() || null,
        experience: content.experience.map((exp) => ({
          ...exp,
          highlights: (exp.highlights || []).map((s) => s.trim()).filter(Boolean),
        })),
        projects: content.projects.map((proj) => ({
          ...proj,
          highlights: (proj.highlights || []).map((s) => s.trim()).filter(Boolean),
          tech_stack: (proj.tech_stack || []).map((s) => s.trim()).filter(Boolean),
        })),
        skills: content.skills.map((grp) => ({
          ...grp,
          items: (grp.items || []).map((s) => s.trim()).filter(Boolean),
        })),
      };
      const updated = await resumesApi.update(initialResume.id, {
        title: title.trim(),
        mode,
        template,
        target_role: targetRole.trim() || null,
        target_company: targetCompany.trim() || null,
        job_description: jobDescription.trim() || null,
        content: cleanedContent,
      });
      if (!silent) {
        setContent(updated.content);
        toast({ title: 'Resume saved.' });
      } else {
        // Sync server-assigned entry_ids without overwriting live typed fields.
        setContent((prev) => ({
          ...prev,
          experience: prev.experience.map((item, i) => ({
            ...item,
            entry_id: item.entry_id || updated.content.experience[i]?.entry_id || null,
          })),
          education: prev.education.map((item, i) => ({
            ...item,
            entry_id: item.entry_id || updated.content.education[i]?.entry_id || null,
          })),
          projects: prev.projects.map((item, i) => ({
            ...item,
            entry_id: item.entry_id || updated.content.projects[i]?.entry_id || null,
          })),
          certifications: prev.certifications.map((item, i) => ({
            ...item,
            entry_id: item.entry_id || updated.content.certifications[i]?.entry_id || null,
          })),
        }));
      }
      setDirty(false);
      setPreviewRevision((r) => r + 1);
    } catch (err) {
      setSaveError(errorLabel(err));
    } finally {
      setSaving(false);
    }
  };

  // Debounced auto-save for live PDF preview when dirty
  useEffect(() => {
    if (!dirty) return;
    const timer = window.setTimeout(() => {
      void handleSave(true);
    }, 1200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, title, mode, template, targetRole, targetCompany, jobDescription, content]);

  const handleSetDefault = async (checked: boolean) => {
    if (!checked) {
      setDefaultBusy(true);
      try {
        await resumesApi.update(initialResume.id, { is_default: false });
        setIsDefault(false);
        toast({ title: 'Removed as primary resume.' });
      } catch (err) {
        toast({ variant: 'warn', title: 'Update failed', description: errorLabel(err) });
      } finally {
        setDefaultBusy(false);
      }
      return;
    }
    setDefaultBusy(true);
    try {
      await resumesApi.setDefault(initialResume.id);
      setIsDefault(true);
      toast({ title: 'Set as primary resume.' });
    } catch (err) {
      toast({ variant: 'warn', title: 'Could not set default', description: errorLabel(err) });
    } finally {
      setDefaultBusy(false);
    }
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      const res = await resumesApi.share(initialResume.id);
      setShareToken(res.share_token);
      const url =
        typeof window !== 'undefined' ? `${window.location.origin}${res.share_path}` : res.share_path;
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      }
      toast({ title: 'Public share link copied to clipboard.' });
    } catch (err) {
      toast({ variant: 'warn', title: 'Could not share', description: errorLabel(err) });
    } finally {
      setSharing(false);
    }
  };

  const handleRevokeShare = async () => {
    setSharing(true);
    try {
      await resumesApi.revokeShare(initialResume.id);
      setShareToken(null);
      toast({ title: 'Share link revoked.' });
    } catch (err) {
      toast({ variant: 'warn', title: 'Could not revoke', description: errorLabel(err) });
    } finally {
      setSharing(false);
    }
  };

  const setExperience = (idx: number, patch: Partial<ExperienceItem>) => {
    setDirty(true);
    setContent((prev) => ({
      ...prev,
      experience: prev.experience.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const setEducation = (idx: number, patch: Partial<EducationItem>) => {
    setDirty(true);
    setContent((prev) => ({
      ...prev,
      education: prev.education.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const setProject = (idx: number, patch: Partial<ProjectItem>) => {
    setDirty(true);
    setContent((prev) => ({
      ...prev,
      projects: prev.projects.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const setSkillGroup = (idx: number, patch: Partial<SkillGroup>) => {
    setDirty(true);
    setContent((prev) => ({
      ...prev,
      skills: prev.skills.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const setCertification = (idx: number, patch: Partial<CertificationItem>) => {
    setDirty(true);
    setContent((prev) => ({
      ...prev,
      certifications: prev.certifications.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const setLanguage = (idx: number, patch: Partial<LanguageItem>) => {
    setDirty(true);
    setContent((prev) => ({
      ...prev,
      languages: prev.languages.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Job Seeker', href: '/jobseeker/dashboard' },
          { label: 'Resumes', href: '/jobseeker/resumes' },
          { label: title || 'Edit Resume' },
        ]}
        title={title || 'Edit Resume'}
        subtitle={
          dirty ? 'Unsaved edits — auto-saving for live PDF preview…' : 'All changes saved.'
        }
        actions={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {shareToken ? (
              <>
                <Link
                  href={`/resumes/share/${shareToken}`}
                  target="_blank"
                  className="fm-btn fm-btn--ghost fm-btn--sm"
                >
                  <Icon name="openElsewhere" size={14} />
                  Public Link
                </Link>
                <Button
                  variant="ghost"
                  className="fm-btn--sm"
                  loading={sharing}
                  onClick={handleRevokeShare}
                >
                  Revoke Share
                </Button>
              </>
            ) : (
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
            <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
              <Button
                variant="ghost"
                className="fm-btn--sm"
                loading={downloadingDocs}
                disabled={documents.length === 0 || downloadingDocs}
                title={
                  documents.length === 0
                    ? 'Upload at least one supporting document to download combined PDF'
                    : 'Download all supporting documents as one ordered PDF'
                }
                onClick={() => void handleDownloadAllDocs()}
                style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
              >
                <Icon name="download" size={14} />
                Download all documents (PDF) ({documents.length})
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="fm-btn--sm"
                aria-label="Manage combined documents"
                aria-expanded={docsMenuOpen}
                onClick={() => setDocsMenuOpen((o) => !o)}
                style={{
                  borderTopLeftRadius: 0,
                  borderBottomLeftRadius: 0,
                  borderLeft: '1px solid var(--fm-border)',
                  paddingLeft: 8,
                  paddingRight: 8,
                }}
              >
                ▾
              </Button>
              {docsMenuOpen && (
                <div
                  role="menu"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    right: 0,
                    zIndex: 30,
                    minWidth: 230,
                    padding: 6,
                    borderRadius: 'var(--fm-r-sm)',
                    border: '1px solid var(--fm-border)',
                    background: 'var(--fm-surface)',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="fm-btn fm-btn--ghost fm-btn--sm"
                    style={{ justifyContent: 'flex-start', width: '100%' }}
                    onClick={() => {
                      setDocsMenuOpen(false);
                      setCombinedModalOpen(true);
                    }}
                  >
                    <Icon name="openElsewhere" size={14} />
                    Preview, Replace &amp; Rearrange ({documents.length})
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="fm-btn fm-btn--ghost fm-btn--sm"
                    disabled={documents.length === 0 || downloadingDocs}
                    style={{ justifyContent: 'flex-start', width: '100%' }}
                    onClick={() => {
                      setDocsMenuOpen(false);
                      void handleDownloadAllDocs();
                    }}
                  >
                    <Icon name="download" size={14} />
                    Download Combined PDF
                  </button>
                </div>
              )}
            </div>
            <Button
              variant="primary"
              className="fm-btn--sm"
              loading={saving}
              onClick={() => void handleSave(false)}
            >
              <Icon name="done" size={14} />
              Save
            </Button>
          </div>
        }
      />

      {saveError && (
        <Banner>
          <strong>Save error:</strong> {saveError}
        </Banner>
      )}

      {aiError && (
        <Banner>
          <strong>AI unavailable:</strong> {aiError}
        </Banner>
      )}

      <MissingFieldsBanner resumeId={initialResume.id} revision={previewRevision} />

      <div className="fm-row" style={{ gap: 16, alignItems: 'flex-start' }}>
        {/* Left column: Editor Sections */}
        <div style={{ flex: '1.2 1 460px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
              <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                Resume Settings
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Badge variant={mode === 'tailored' ? 'soft' : 'neutral'}>
                  {mode === 'tailored' ? 'Tailored' : 'Standard'}
                </Badge>
                <Switch
                  label="Primary resume"
                  checked={isDefault}
                  disabled={defaultBusy}
                  onCheckedChange={(v) => void handleSetDefault(v)}
                />
              </div>
            </div>

            <div className="fm-row" style={{ gap: 12 }}>
              <div style={{ flex: '1 1 220px' }}>
                <label style={labelStyle}>Resume Title</label>
                <input
                  style={inputStyle}
                  value={title}
                  onChange={(e) => {
                    setDirty(true);
                    setTitle(e.target.value);
                  }}
                />
              </div>
              <div style={{ flex: '1 1 180px' }}>
                <label style={labelStyle}>Mode</label>
                <select
                  style={inputStyle}
                  value={mode}
                  onChange={(e) => {
                    setDirty(true);
                    setMode(e.target.value as ResumeMode);
                  }}
                >
                  <option value="candidate">Standard (Candidate)</option>
                  <option value="tailored">Tailored (Job-specific)</option>
                </select>
              </div>
            </div>

            <div className="fm-row" style={{ gap: 12, marginTop: 12 }}>
              <div style={{ flex: '1 1 200px' }}>
                <label style={labelStyle}>Target Role</label>
                <input
                  style={inputStyle}
                  value={targetRole}
                  onChange={(e) => {
                    setDirty(true);
                    setTargetRole(e.target.value);
                  }}
                  placeholder="e.g. Backend Engineer"
                />
              </div>
              {mode === 'tailored' && (
                <div style={{ flex: '1 1 200px' }}>
                  <label style={labelStyle}>Target Company</label>
                  <input
                    style={inputStyle}
                    value={targetCompany}
                    onChange={(e) => {
                      setDirty(true);
                      setTargetCompany(e.target.value);
                    }}
                    placeholder="e.g. Acme Corp"
                  />
                </div>
              )}
            </div>

            {mode === 'tailored' && (
              <div style={{ marginTop: 12 }}>
                <label style={labelStyle}>Target Job Description</label>
                <textarea
                  rows={4}
                  style={{ ...inputStyle, resize: 'vertical' }}
                  value={jobDescription}
                  onChange={(e) => {
                    setDirty(true);
                    setJobDescription(e.target.value);
                  }}
                  placeholder="Paste the job description for this tailored resume…"
                />
              </div>
            )}

            <div style={{ marginTop: 16 }}>
              <label style={labelStyle}>Template</label>
              <TemplatePicker
                templates={templates}
                value={template}
                previewResumeId={initialResume.id}
                onChange={(tpl) => {
                  setDirty(true);
                  setTemplate(tpl);
                }}
              />
            </div>
          </Card>

          {/* Contact Info */}
          <Card>
            <h2 className="fm-display" style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700 }}>
              Contact Details
            </h2>
            <div className="fm-row" style={{ gap: 12 }}>
              <div style={{ flex: '1 1 210px' }}>
                <label style={labelStyle}>Full Name *</label>
                <input
                  style={inputStyle}
                  value={content.contact.full_name}
                  onChange={(e) => updateContact({ full_name: e.target.value })}
                />
              </div>
              <div style={{ flex: '1 1 210px' }}>
                <label style={labelStyle}>Headline</label>
                <input
                  style={inputStyle}
                  value={content.contact.headline || ''}
                  onChange={(e) => updateContact({ headline: e.target.value || null })}
                />
              </div>
              <div style={{ flex: '1 1 210px' }}>
                <label style={labelStyle}>Email</label>
                <input
                  type="email"
                  style={inputStyle}
                  value={content.contact.email || ''}
                  onChange={(e) => updateContact({ email: e.target.value || null })}
                />
              </div>
              <div style={{ flex: '1 1 210px' }}>
                <label style={labelStyle}>Phone</label>
                <input
                  style={inputStyle}
                  value={content.contact.phone || ''}
                  placeholder="+91 98765 43210"
                  onChange={(e) => updateContact({ phone: e.target.value || null })}
                />
              </div>
              <div style={{ flex: '1 1 210px' }}>
                <label style={labelStyle}>Location</label>
                <input
                  style={inputStyle}
                  value={content.contact.location || ''}
                  onChange={(e) => updateContact({ location: e.target.value || null })}
                />
              </div>
              <div style={{ flex: '1 1 210px' }}>
                <label style={labelStyle}>LinkedIn</label>
                <input
                  style={inputStyle}
                  value={content.contact.linkedin || ''}
                  onChange={(e) => updateContact({ linkedin: e.target.value || null })}
                />
              </div>
              <div style={{ flex: '1 1 210px' }}>
                <label style={labelStyle}>GitHub</label>
                <input
                  style={inputStyle}
                  value={content.contact.github || ''}
                  onChange={(e) => updateContact({ github: e.target.value || null })}
                />
              </div>
              <div style={{ flex: '1 1 210px' }}>
                <label style={labelStyle}>Website</label>
                <input
                  style={inputStyle}
                  value={content.contact.website || ''}
                  onChange={(e) => updateContact({ website: e.target.value || null })}
                />
              </div>
            </div>
          </Card>

          {/* Summary */}
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                Professional Summary
              </h2>
              <Button
                variant="ghost"
                className="fm-btn--sm"
                loading={aiBusyKey === 'summary'}
                disabled={aiBusyKey !== null}
                onClick={async () => {
                  setAiBusyKey('summary');
                  setAiError(null);
                  try {
                    const res = await resumesApi.aiWriteSummary(initialResume.id, targetRole || null);
                    setDirty(true);
                    setContent((prev) => ({ ...prev, summary: res.summary }));
                    toast({ title: 'AI summary generated.' });
                  } catch (err) {
                    setAiError(aiErrorMessage(err));
                  } finally {
                    setAiBusyKey(null);
                  }
                }}
              >
                <Icon name="readiness" size={14} />
                Write Summary with AI
              </Button>
            </div>
            <textarea
              rows={4}
              style={{ ...inputStyle, resize: 'vertical' }}
              value={content.summary || ''}
              onChange={(e) => {
                setDirty(true);
                setContent((prev) => ({ ...prev, summary: e.target.value || null }));
              }}
              placeholder="Concise 2–4 sentence summary highlighting impact and domain…"
            />
          </Card>

          {/* Experience */}
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                Experience
              </h2>
              <Button
                variant="ghost"
                className="fm-btn--sm"
                onClick={() => {
                  setDirty(true);
                  setContent((prev) => ({
                    ...prev,
                    experience: [
                      ...prev.experience,
                      { company: 'Company', position: 'Role', start_date: null, end_date: null, location: null, highlights: [] },
                    ],
                  }));
                }}
              >
                <Icon name="add" size={14} />
                Add Experience
              </Button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {content.experience.map((exp, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: 12,
                    borderRadius: 'var(--fm-r-sm)',
                    border: '1px solid var(--fm-border)',
                    background: 'var(--fm-bg)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div className="fm-row" style={{ gap: 10 }}>
                    <div style={{ flex: '1 1 180px' }}>
                      <label style={labelStyle}>Position *</label>
                      <input
                        style={inputStyle}
                        value={exp.position}
                        onChange={(e) => setExperience(idx, { position: e.target.value })}
                      />
                    </div>
                    <div style={{ flex: '1 1 180px' }}>
                      <label style={labelStyle}>Company *</label>
                      <input
                        style={inputStyle}
                        value={exp.company}
                        onChange={(e) => setExperience(idx, { company: e.target.value })}
                      />
                    </div>
                    <div style={{ flex: '1 1 120px' }}>
                      <label style={labelStyle}>Start (YYYY-MM)</label>
                      <input
                        style={inputStyle}
                        value={exp.start_date != null ? String(exp.start_date) : ''}
                        onChange={(e) => setExperience(idx, { start_date: e.target.value || null })}
                      />
                    </div>
                    <div style={{ flex: '1 1 120px' }}>
                      <label style={labelStyle}>End (YYYY-MM / present)</label>
                      <input
                        style={inputStyle}
                        value={exp.end_date != null ? String(exp.end_date) : ''}
                        onChange={(e) => setExperience(idx, { end_date: e.target.value || null })}
                      />
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Highlights (one bullet per line)</label>
                    <textarea
                      rows={3}
                      style={{ ...inputStyle, resize: 'vertical' }}
                      value={(exp.highlights || []).join('\n')}
                      onChange={(e) =>
                        setExperience(idx, {
                          highlights: e.target.value.split('\n'),
                        })
                      }
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <Button
                      variant="ghost"
                      className="fm-btn--sm"
                      loading={aiBusyKey === `exp-${idx}`}
                      disabled={aiBusyKey !== null || !(exp.highlights && exp.highlights[0])}
                      onClick={async () => {
                        const first = exp.highlights?.[0];
                        if (!first) return;
                        setAiBusyKey(`exp-${idx}`);
                        setAiError(null);
                        try {
                          const res = await resumesApi.aiRewriteBullet(
                            initialResume.id,
                            first,
                            `${exp.position} at ${exp.company}`
                          );
                          setExperience(idx, {
                            highlights: [res.bullet, ...exp.highlights.slice(1)],
                          });
                          toast({ title: 'First bullet rewritten with AI.' });
                        } catch (err) {
                          setAiError(aiErrorMessage(err));
                        } finally {
                          setAiBusyKey(null);
                        }
                      }}
                    >
                      <Icon name="readiness" size={14} />
                      Rewrite 1st Bullet with AI
                    </Button>
                    <Button
                      variant="ghost"
                      className="fm-btn--sm"
                      onClick={() => requestEntryRemove('experience', idx, exp.entry_id)}
                    >
                      <Icon name="delete" size={14} />
                      Remove
                    </Button>
                  </div>
                  <ResumeDocumentsArea
                    resumeId={initialResume.id}
                    section="experience"
                    entryId={exp.entry_id}
                    saved={Boolean(exp.entry_id)}
                    documents={docsFor('experience', exp.entry_id)}
                    loading={docsLoading}
                    onDocumentsChange={setDocuments}
                  />
                </div>
              ))}
            </div>
          </Card>

          {/* Education */}
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                Education
              </h2>
              <Button
                variant="ghost"
                className="fm-btn--sm"
                onClick={() => {
                  setDirty(true);
                  setContent((prev) => ({
                    ...prev,
                    education: [
                      ...prev.education,
                      { institution: 'University', degree: 'B.Tech', area: 'Computer Science', end_date: null, grade: null, highlights: [] },
                    ],
                  }));
                }}
              >
                <Icon name="add" size={14} />
                Add Education
              </Button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {content.education.map((edu, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: 12,
                    borderRadius: 'var(--fm-r-sm)',
                    border: '1px solid var(--fm-border)',
                    background: 'var(--fm-bg)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div className="fm-row" style={{ gap: 10 }}>
                    <div style={{ flex: '1 1 200px' }}>
                      <label style={labelStyle}>Institution *</label>
                      <input
                        style={inputStyle}
                        value={edu.institution}
                        onChange={(e) => setEducation(idx, { institution: e.target.value })}
                      />
                    </div>
                    <div style={{ flex: '1 1 140px' }}>
                      <label style={labelStyle}>Degree</label>
                      <input
                        style={inputStyle}
                        value={edu.degree || ''}
                        onChange={(e) => setEducation(idx, { degree: e.target.value || null })}
                      />
                    </div>
                    <div style={{ flex: '1 1 160px' }}>
                      <label style={labelStyle}>Field / Area *</label>
                      <input
                        style={inputStyle}
                        value={edu.area || ''}
                        placeholder="e.g. Computer Science"
                        onChange={(e) => setEducation(idx, { area: e.target.value || null })}
                      />
                    </div>
                    <div style={{ flex: '1 1 110px' }}>
                      <label style={labelStyle}>End (YYYY-MM)</label>
                      <input
                        style={inputStyle}
                        value={edu.end_date != null ? String(edu.end_date) : ''}
                        onChange={(e) => setEducation(idx, { end_date: e.target.value || null })}
                      />
                    </div>
                    <div style={{ flex: '1 1 110px' }}>
                      <label style={labelStyle}>Grade / CGPA</label>
                      <input
                        style={inputStyle}
                        value={edu.grade || ''}
                        onChange={(e) => setEducation(idx, { grade: e.target.value || null })}
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <Button
                      variant="ghost"
                      className="fm-btn--sm"
                      onClick={() => requestEntryRemove('education', idx, edu.entry_id)}
                    >
                      <Icon name="delete" size={14} />
                      Remove
                    </Button>
                  </div>
                  <ResumeDocumentsArea
                    resumeId={initialResume.id}
                    section="education"
                    entryId={edu.entry_id}
                    saved={Boolean(edu.entry_id)}
                    documents={docsFor('education', edu.entry_id)}
                    loading={docsLoading}
                    onDocumentsChange={setDocuments}
                  />
                </div>
              ))}
            </div>
            <ResumeDocumentsArea
              resumeId={initialResume.id}
              section="skills"
              entryId={null}
              saved
              documents={docsFor('skills', null)}
              loading={docsLoading}
              onDocumentsChange={setDocuments}
            />
          </Card>

          {/* Projects */}
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                Projects
              </h2>
              <Button
                variant="ghost"
                className="fm-btn--sm"
                onClick={() => {
                  setDirty(true);
                  setContent((prev) => ({
                    ...prev,
                    projects: [
                      ...prev.projects,
                      { name: 'Project', role: null, summary: null, highlights: [], tech_stack: [] },
                    ],
                  }));
                }}
              >
                <Icon name="add" size={14} />
                Add Project
              </Button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {content.projects.map((proj, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: 12,
                    borderRadius: 'var(--fm-r-sm)',
                    border: '1px solid var(--fm-border)',
                    background: 'var(--fm-bg)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div className="fm-row" style={{ gap: 10 }}>
                    <div style={{ flex: '1 1 200px' }}>
                      <label style={labelStyle}>Project Name *</label>
                      <input
                        style={inputStyle}
                        value={proj.name}
                        onChange={(e) => setProject(idx, { name: e.target.value })}
                      />
                    </div>
                    <div style={{ flex: '1 1 200px' }}>
                      <label style={labelStyle}>Tech Stack (comma-separated)</label>
                      <input
                        style={inputStyle}
                        value={(proj.tech_stack || []).join(',')}
                        onChange={(e) =>
                          setProject(idx, {
                            tech_stack: e.target.value.split(','),
                          })
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Highlights (one per line)</label>
                    <textarea
                      rows={2}
                      style={{ ...inputStyle, resize: 'vertical' }}
                      value={(proj.highlights || []).join('\n')}
                      onChange={(e) =>
                        setProject(idx, {
                          highlights: e.target.value.split('\n'),
                        })
                      }
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <Button
                      variant="ghost"
                      className="fm-btn--sm"
                      onClick={() => requestEntryRemove('projects', idx, proj.entry_id)}
                    >
                      <Icon name="delete" size={14} />
                      Remove
                    </Button>
                  </div>
                  <ResumeDocumentsArea
                    resumeId={initialResume.id}
                    section="projects"
                    entryId={proj.entry_id}
                    saved={Boolean(proj.entry_id)}
                    documents={docsFor('projects', proj.entry_id)}
                    loading={docsLoading}
                    onDocumentsChange={setDocuments}
                  />
                </div>
              ))}
            </div>
            <ResumeDocumentsArea
              resumeId={initialResume.id}
              section="skills"
              entryId={null}
              saved
              documents={docsFor('skills', null)}
              loading={docsLoading}
              onDocumentsChange={setDocuments}
            />
          </Card>

          {/* Skills */}
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                Skills
              </h2>
              <Button
                variant="ghost"
                className="fm-btn--sm"
                onClick={() => {
                  setDirty(true);
                  setContent((prev) => ({
                    ...prev,
                    skills: [...prev.skills, { category: 'Technical', items: [] }],
                  }));
                }}
              >
                <Icon name="add" size={14} />
                Add Skill Group
              </Button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {content.skills.map((grp, idx) => (
                <div key={idx} className="fm-row" style={{ gap: 10, alignItems: 'flex-end' }}>
                  <div style={{ flex: '1 1 160px' }}>
                    <label style={labelStyle}>Category</label>
                    <input
                      style={inputStyle}
                      value={grp.category}
                      onChange={(e) => setSkillGroup(idx, { category: e.target.value })}
                    />
                  </div>
                  <div style={{ flex: '2 1 260px' }}>
                    <label style={labelStyle}>Skills (comma-separated)</label>
                    <input
                      style={inputStyle}
                      value={(grp.items || []).join(',')}
                      onChange={(e) =>
                        setSkillGroup(idx, {
                          items: e.target.value.split(','),
                        })
                      }
                    />
                  </div>
                  <Button
                    variant="ghost"
                    className="fm-btn--sm"
                    onClick={() => {
                      setDirty(true);
                      setContent((prev) => ({
                        ...prev,
                        skills: prev.skills.filter((_, i) => i !== idx),
                      }));
                    }}
                  >
                    <Icon name="delete" size={14} />
                  </Button>
                </div>
              ))}
            </div>
            <ResumeDocumentsArea
              resumeId={initialResume.id}
              section="skills"
              entryId={null}
              saved
              documents={docsFor('skills', null)}
              loading={docsLoading}
              onDocumentsChange={setDocuments}
            />
          </Card>

          {/* Certifications & Languages */}
          <Card>
            <div className="fm-row" style={{ gap: 16 }}>
              <div style={{ flex: '1 1 240px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <h3 className="fm-display" style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                    Certifications
                  </h3>
                  <Button
                    variant="ghost"
                    className="fm-btn--sm"
                    onClick={() => {
                      setDirty(true);
                      setContent((prev) => ({
                        ...prev,
                        certifications: [...prev.certifications, { name: 'Certification', issuer: null, date: null }],
                      }));
                    }}
                  >
                    <Icon name="add" size={14} />
                  </Button>
                </div>
                {content.certifications.map((c, idx) => (
                  <div key={idx} style={{ marginBottom: 10 }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        style={inputStyle}
                        value={c.name}
                        placeholder="Name"
                        onChange={(e) => setCertification(idx, { name: e.target.value })}
                      />
                      <input
                        style={inputStyle}
                        value={c.issuer || ''}
                        placeholder="Issuer"
                        onChange={(e) => setCertification(idx, { issuer: e.target.value || null })}
                      />
                      <Button
                        variant="ghost"
                        className="fm-btn--sm"
                        onClick={() => requestEntryRemove('certifications', idx, c.entry_id)}
                      >
                        <Icon name="close" size={12} />
                      </Button>
                    </div>
                    <ResumeDocumentsArea
                      resumeId={initialResume.id}
                      section="certifications"
                      entryId={c.entry_id}
                      saved={Boolean(c.entry_id)}
                      documents={docsFor('certifications', c.entry_id)}
                      loading={docsLoading}
                      onDocumentsChange={setDocuments}
                    />
                  </div>
                ))}
              </div>

              <div style={{ flex: '1 1 240px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <h3 className="fm-display" style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                    Languages
                  </h3>
                  <Button
                    variant="ghost"
                    className="fm-btn--sm"
                    onClick={() => {
                      setDirty(true);
                      setContent((prev) => ({
                        ...prev,
                        languages: [...prev.languages, { name: 'English', proficiency: 'Fluent' }],
                      }));
                    }}
                  >
                    <Icon name="add" size={14} />
                  </Button>
                </div>
                {content.languages.map((lang, idx) => (
                  <div key={idx} style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                    <input
                      style={inputStyle}
                      value={lang.name}
                      placeholder="Language"
                      onChange={(e) => setLanguage(idx, { name: e.target.value })}
                    />
                    <input
                      style={inputStyle}
                      value={lang.proficiency || ''}
                      placeholder="Proficiency"
                      onChange={(e) => setLanguage(idx, { proficiency: e.target.value || null })}
                    />
                    <Button
                      variant="ghost"
                      className="fm-btn--sm"
                      onClick={() => {
                        setDirty(true);
                        setContent((prev) => ({
                          ...prev,
                          languages: prev.languages.filter((_, i) => i !== idx),
                        }));
                      }}
                    >
                      <Icon name="close" size={12} />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          {/* India-specific optional fields */}
          {template.startsWith('india_') && (
            <Card>
              <h2 className="fm-display" style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700 }}>
                India Resume Details (Optional)
              </h2>
              <div className="fm-row" style={{ gap: 10 }}>
                <div style={{ flex: '1 1 180px' }}>
                  <label style={labelStyle}>Notice Period</label>
                  <input
                    style={inputStyle}
                    value={content.india?.notice_period || ''}
                    onChange={(e) => {
                      setDirty(true);
                      setContent((prev) => ({
                        ...prev,
                        india: { ...prev.india, notice_period: e.target.value || null },
                      }));
                    }}
                  />
                </div>
                <div style={{ flex: '1 1 180px' }}>
                  <label style={labelStyle}>Current CTC</label>
                  <input
                    style={inputStyle}
                    value={content.india?.current_ctc || ''}
                    onChange={(e) => {
                      setDirty(true);
                      setContent((prev) => ({
                        ...prev,
                        india: { ...prev.india, current_ctc: e.target.value || null },
                      }));
                    }}
                  />
                </div>
                <div style={{ flex: '1 1 180px' }}>
                  <label style={labelStyle}>Expected CTC</label>
                  <input
                    style={inputStyle}
                    value={content.india?.expected_ctc || ''}
                    onChange={(e) => {
                      setDirty(true);
                      setContent((prev) => ({
                        ...prev,
                        india: { ...prev.india, expected_ctc: e.target.value || null },
                      }));
                    }}
                  />
                </div>
              </div>
            </Card>
          )}
        </div>

        {/* Right column: ATS & Tailoring + Debounced Live PDF Preview */}
        <div style={{ flex: '1 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16, position: 'sticky', top: 20 }}>
          <AtsPanel
            resumeId={initialResume.id}
            mode={mode}
            targetRole={targetRole}
            targetCompany={targetCompany}
            jobDescription={jobDescription}
            initialReport={initialResume.ats_report}
            onApplyTailoredSummary={(summary) => {
              setDirty(true);
              setContent((prev) => ({ ...prev, summary }));
            }}
          />
          <ResumePreview
            resumeId={initialResume.id}
            template={template}
            revision={previewRevision}
            title={title}
          />
        </div>
      </div>

      <Modal
        open={Boolean(pendingEntryRemove)}
        onOpenChange={(open) => {
          if (!open) setPendingEntryRemove(null);
        }}
        title="Remove entry and its documents?"
        description={
          pendingEntryRemove
            ? `This entry has ${pendingEntryRemove.docCount} supporting document${pendingEntryRemove.docCount === 1 ? '' : 's'} attached. Removing this entry will also remove its documents.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="ghost"
              className="fm-btn--sm"
              onClick={() => setPendingEntryRemove(null)}
            >
              Cancel
            </Button>
            <Button
              variant="dark"
              className="fm-btn--sm"
              onClick={() => {
                if (!pendingEntryRemove) return;
                performEntryRemove(
                  pendingEntryRemove.section,
                  pendingEntryRemove.index,
                  pendingEntryRemove.entryId
                );
                setPendingEntryRemove(null);
              }}
            >
              <Icon name="delete" size={14} />
              Remove Entry
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>
          Save the resume after removing to confirm deleting the entry and its attachments.
        </p>
      </Modal>

      <CombinedDocumentsModal
        open={combinedModalOpen}
        onOpenChange={setCombinedModalOpen}
        resumeId={initialResume.id}
        title={title}
        documents={documents}
        onDocumentsChange={setDocuments}
        onDownload={() => void handleDownloadAllDocs()}
        downloading={downloadingDocs}
      />
    </div>
  );
}
