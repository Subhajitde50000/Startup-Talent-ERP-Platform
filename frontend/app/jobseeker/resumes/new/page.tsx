'use client';

import React, { Suspense, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  Icon,
  PageHeader,
  Switch,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { errorLabel, useCareerResource } from '@/components/career-data';
import {
  resumesApi,
  type EngineResumeContent,
  type ResumeMode,
} from '@/lib/api/resumes';
import { TemplatePicker } from '@/components/resumes/TemplatePicker';
import { ResumeEditorSkeletonContent } from './loading';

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

function NewResumeContent() {
  const router = useRouter();
  const { toast } = useToast();

  const prefill = useCareerResource('resumes:prefill', (signal) =>
    resumesApi.profilePrefill(signal)
  );
  const templates = useCareerResource('resumes:templates', (signal) =>
    resumesApi.templates(signal)
  );

  const [usePrefill, setUsePrefill] = useState(true);
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<ResumeMode>('candidate');
  const [template, setTemplate] = useState('india_corporate');
  const [targetRole, setTargetRole] = useState('');
  const [targetCompany, setTargetCompany] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [isDefault, setIsDefault] = useState(false);

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  if (prefill.loading || templates.loading) {
    return <ResumeEditorSkeletonContent />;
  }

  const templateList = templates.data?.items || [];
  const prefillContent = prefill.data?.content;
  const missingList = prefill.data?.missing_fields || [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setCreateError('Please enter a resume title.');
      return;
    }

    const baseContent: EngineResumeContent =
      usePrefill && prefillContent
        ? {
            ...prefillContent,
            mode,
            target_role: targetRole.trim() || prefillContent.target_role || null,
            target_company: targetCompany.trim() || null,
            job_description: jobDescription.trim() || null,
          }
        : {
            mode,
            target_role: targetRole.trim() || null,
            target_company: targetCompany.trim() || null,
            job_description: jobDescription.trim() || null,
            contact: { full_name: prefillContent?.contact.full_name || 'Candidate' },
            summary: null,
            experience: [],
            education: [],
            projects: [],
            skills: [],
            certifications: [],
            languages: [],
            india: {},
          };

    setCreating(true);
    setCreateError(null);
    try {
      const created = await resumesApi.create({
        title: title.trim(),
        mode,
        template,
        target_role: targetRole.trim() || baseContent.target_role || null,
        target_company: targetCompany.trim() || null,
        job_description: jobDescription.trim() || null,
        is_default: isDefault,
        content: baseContent,
      });
      toast({ title: 'Resume created.' });
      router.push(`/jobseeker/resumes/${created.id}`);
    } catch (err) {
      setCreateError(errorLabel(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleCreate(e)} className="space-y-6" style={{ maxWidth: 880 }}>
      <PageHeader
        breadcrumbs={[
          { label: 'Job Seeker', href: '/jobseeker/dashboard' },
          { label: 'Resumes', href: '/jobseeker/resumes' },
          { label: 'New Resume' },
        ]}
        title="New Resume"
        subtitle="Start pre-filled from your Forma profile or create a tailored version for a specific role."
      />

      {Boolean(prefill.error) && (
        <Banner>
          <strong>Profile pre-fill unavailable:</strong> {errorLabel(prefill.error)}
        </Banner>
      )}

      {usePrefill && missingList.length > 0 && (
        <Banner>
          <div>
            <strong>Profile gaps detected:</strong> Your profile is missing{' '}
            {missingList.slice(0, 6).join(', ')}
            {missingList.length > 6 ? ` (+${missingList.length - 6} more)` : ''}. You can fill
            these in the editor right after creating.
          </div>
        </Banner>
      )}

      <Card className="space-y-4">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
              Basic Setup
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--fm-muted)' }}>
              Choose standard or job-tailored mode and whether to pre-fill from your profile.
            </p>
          </div>
          <Switch
            label="Pre-fill from profile"
            checked={usePrefill}
            onCheckedChange={setUsePrefill}
          />
        </div>

        <div className="fm-row" style={{ gap: 12 }}>
          <div style={{ flex: '2 1 260px' }}>
            <label style={labelStyle}>Resume Title *</label>
            <input
              style={inputStyle}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Backend Engineer — India Corporate"
              required
            />
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <label style={labelStyle}>Mode</label>
            <select
              style={inputStyle}
              value={mode}
              onChange={(e) => setMode(e.target.value as ResumeMode)}
            >
              <option value="candidate">Standard (Candidate)</option>
              <option value="tailored">Tailored (Target Company/Job)</option>
            </select>
          </div>
        </div>

        <div className="fm-row" style={{ gap: 12 }}>
          <div style={{ flex: '1 1 220px' }}>
            <label style={labelStyle}>Target Role</label>
            <input
              style={inputStyle}
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder={prefillContent?.target_role || 'e.g. Software Engineer'}
            />
          </div>
          {mode === 'tailored' && (
            <div style={{ flex: '1 1 220px' }}>
              <label style={labelStyle}>Target Company</label>
              <input
                style={inputStyle}
                value={targetCompany}
                onChange={(e) => setTargetCompany(e.target.value)}
                placeholder="e.g. Acme Tech"
              />
            </div>
          )}
        </div>

        {mode === 'tailored' && (
          <div>
            <label style={labelStyle}>Job Description</label>
            <textarea
              rows={4}
              style={{ ...inputStyle, resize: 'vertical' }}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste the job description you are tailoring this resume for…"
            />
          </div>
        )}

        <div style={{ paddingTop: 4 }}>
          <Switch
            label="Set as primary default resume"
            checked={isDefault}
            onCheckedChange={setIsDefault}
          />
        </div>
      </Card>

      <Card className="space-y-3">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
            Choose Template
          </h2>
          <Badge variant="soft">RenderCV</Badge>
        </div>
        <TemplatePicker templates={templateList} value={template} onChange={setTemplate} />
      </Card>

      {createError && <Banner>{createError}</Banner>}

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <Link href="/jobseeker/resumes" className="fm-btn fm-btn--ghost">
          Cancel
        </Link>
        <Button type="submit" variant="primary" loading={creating}>
          <Icon name="add" size={16} />
          Create &amp; Open Editor
        </Button>
      </div>
    </form>
  );
}

export default function NewResumePage() {
  return (
    <ToastProvider>
      <AppShell role="jobseeker">
        <Suspense fallback={<ResumeEditorSkeletonContent />}>
          <NewResumeContent />
        </Suspense>
      </AppShell>
    </ToastProvider>
  );
}
