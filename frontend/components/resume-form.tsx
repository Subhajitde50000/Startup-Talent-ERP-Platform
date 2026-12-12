'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Badge,
  Banner,
  Button,
  Card,
  Icon,
  PageHeader,
  useToast,
} from '@/components/ui/index';
import {
  api,
  type ResumeCreate,
  type ResumeEducationInput,
  type ResumeExperienceInput,
  type ResumeProfilePrefill,
  type ResumeRead,
  type ResumeSource,
  type ResumeStatus,
} from '@/lib/api/client';
import { errorLabel } from '@/components/career-data';
import { ResumePdfPreviewModal } from '@/components/resume-pdf-preview-modal';

export interface ResumeFormInitialData {
  id?: string;
  title?: string | null;
  target_role?: string | null;
  status?: ResumeStatus;
  source?: ResumeSource;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  linkedin_url?: string | null;
  github_url?: string | null;
  website_url?: string | null;
  summary?: string | null;
  experiences?: ResumeExperienceInput[];
  education?: ResumeEducationInput[];
  skills?: Array<{ name: string } | string>;
}

interface ExperienceDraft {
  job_title: string;
  company: string;
  location: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  bulletsText: string;
}

interface EducationDraft {
  degree: string;
  institution: string;
  field_of_study: string;
  start_year: string;
  end_year: string;
  grade: string;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 42,
  padding: '10px 12px',
  borderRadius: 'var(--fm-r-sm)',
  border: '1px solid var(--fm-border)',
  background: 'var(--fm-surface)',
  color: 'var(--fm-ink)',
  fontSize: 14,
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--fm-muted)',
  marginBottom: 6,
};

function mapExperiences(list?: ResumeExperienceInput[]): ExperienceDraft[] {
  if (!Array.isArray(list) || list.length === 0) return [];
  return list.map((exp) => ({
    job_title: exp.job_title || '',
    company: exp.company || '',
    location: exp.location || '',
    start_date: exp.start_date || '',
    end_date: exp.end_date || '',
    is_current: Boolean(exp.is_current),
    bulletsText: Array.isArray(exp.bullets) ? exp.bullets.join('\n') : '',
  }));
}

function mapEducation(list?: ResumeEducationInput[]): EducationDraft[] {
  if (!Array.isArray(list) || list.length === 0) return [];
  return list.map((edu) => ({
    degree: edu.degree || '',
    institution: edu.institution || '',
    field_of_study: edu.field_of_study || '',
    start_year: edu.start_year != null ? String(edu.start_year) : '',
    end_year: edu.end_year != null ? String(edu.end_year) : '',
    grade: edu.grade || '',
  }));
}

function mapSkills(list?: Array<{ name: string } | string>): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((s) => (typeof s === 'string' ? s.trim() : (s?.name || '').trim()))
    .filter(Boolean);
}

export function ResumeForm({
  mode,
  initialData,
  source = 'manual',
}: {
  mode: 'create' | 'edit';
  initialData?: ResumeFormInitialData | ResumeProfilePrefill | null;
  source?: ResumeSource;
}) {
  const { toast } = useToast();
  const initialId = initialData && 'id' in initialData ? initialData.id : undefined;
  const [savedId, setSavedId] = useState<string | undefined>(initialId);
  const [status, setStatus] = useState<ResumeStatus>(
    initialData && 'status' in initialData && initialData.status
      ? initialData.status
      : 'draft'
  );

  const [title, setTitle] = useState(
    (initialData && 'title' in initialData ? initialData.title : '') || ''
  );
  const [targetRole, setTargetRole] = useState(initialData?.target_role || '');
  const [fullName, setFullName] = useState(initialData?.full_name || '');
  const [email, setEmail] = useState(initialData?.email || '');
  const [phone, setPhone] = useState(initialData?.phone || '');
  const [location, setLocation] = useState(initialData?.location || '');
  const [linkedinUrl, setLinkedinUrl] = useState(initialData?.linkedin_url || '');
  const [githubUrl, setGithubUrl] = useState(initialData?.github_url || '');
  const [websiteUrl, setWebsiteUrl] = useState(initialData?.website_url || '');
  const [summary, setSummary] = useState(initialData?.summary || '');
  const [experiences, setExperiences] = useState<ExperienceDraft[]>(() =>
    mapExperiences(
      initialData && 'experiences' in initialData ? initialData.experiences : undefined
    )
  );
  const [education, setEducation] = useState<EducationDraft[]>(() =>
    mapEducation(
      initialData && 'education' in initialData ? initialData.education : undefined
    )
  );
  const [skills, setSkills] = useState<string[]>(() => mapSkills(initialData?.skills));
  const [skillInput, setSkillInput] = useState('');

  const [savingStatus, setSavingStatus] = useState<ResumeStatus | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewResume, setPreviewResume] = useState<ResumeRead | null>(null);

  // Sync when initialData arrives asynchronously (e.g. after profile prefill modal)
  useEffect(() => {
    if (!initialData) return;
    if ('id' in initialData && initialData.id) setSavedId(initialData.id);
    if ('status' in initialData && initialData.status) setStatus(initialData.status);
    if ('title' in initialData && initialData.title) setTitle(initialData.title);
    setTargetRole(initialData.target_role || '');
    setFullName(initialData.full_name || '');
    setEmail(initialData.email || '');
    setPhone(initialData.phone || '');
    setLocation(initialData.location || '');
    setLinkedinUrl(initialData.linkedin_url || '');
    setGithubUrl(initialData.github_url || '');
    setWebsiteUrl(initialData.website_url || '');
    setSummary(initialData.summary || '');
    setExperiences(
      mapExperiences('experiences' in initialData ? initialData.experiences : undefined)
    );
    setEducation(
      mapEducation('education' in initialData ? initialData.education : undefined)
    );
    setSkills(mapSkills(initialData.skills));
  }, [initialData]);

  const addExperience = () => {
    setExperiences((prev) => [
      ...prev,
      {
        job_title: '',
        company: '',
        location: '',
        start_date: '',
        end_date: '',
        is_current: false,
        bulletsText: '',
      },
    ]);
  };

  const updateExperience = (idx: number, patch: Partial<ExperienceDraft>) => {
    setExperiences((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const removeExperience = (idx: number) => {
    setExperiences((prev) => prev.filter((_, i) => i !== idx));
  };

  const addEducation = () => {
    setEducation((prev) => [
      ...prev,
      {
        degree: '',
        institution: '',
        field_of_study: '',
        start_year: '',
        end_year: '',
        grade: '',
      },
    ]);
  };

  const updateEducation = (idx: number, patch: Partial<EducationDraft>) => {
    setEducation((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const removeEducation = (idx: number) => {
    setEducation((prev) => prev.filter((_, i) => i !== idx));
  };

  const addSkill = () => {
    const parts = skillInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setSkills((prev) => {
      const existing = new Set(prev.map((p) => p.toLowerCase()));
      const next = [...prev];
      for (const part of parts) {
        if (!existing.has(part.toLowerCase())) {
          existing.add(part.toLowerCase());
          next.push(part);
        }
      }
      return next;
    });
    setSkillInput('');
  };

  const removeSkill = (idx: number) => {
    setSkills((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (nextStatus: ResumeStatus) => {
    setFormError(null);
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Please enter a resume title.');
      return;
    }

    const payload: ResumeCreate = {
      title: trimmedTitle,
      target_role: targetRole.trim() || null,
      status: nextStatus,
      source,
      full_name: fullName.trim() || null,
      email: email.trim() || null,
      phone: phone.trim() || null,
      location: location.trim() || null,
      linkedin_url: linkedinUrl.trim() || null,
      github_url: githubUrl.trim() || null,
      website_url: websiteUrl.trim() || null,
      summary: summary.trim() || null,
      experiences: experiences
        .filter((exp) => exp.job_title.trim() || exp.company.trim())
        .map((exp, idx) => ({
          job_title: exp.job_title.trim() || 'Role',
          company: exp.company.trim() || 'Company',
          location: exp.location.trim() || null,
          start_date: exp.start_date.trim() || null,
          end_date: exp.is_current ? null : exp.end_date.trim() || null,
          is_current: exp.is_current,
          bullets: exp.bulletsText
            .split('\n')
            .map((b) => b.trim())
            .filter(Boolean),
          sort_order: idx,
        })),
      education: education
        .filter((edu) => edu.degree.trim() || edu.institution.trim())
        .map((edu, idx) => ({
          degree: edu.degree.trim() || 'Degree',
          institution: edu.institution.trim() || 'Institution',
          field_of_study: edu.field_of_study.trim() || null,
          start_year: edu.start_year.trim() || null,
          end_year: edu.end_year.trim() || null,
          grade: edu.grade.trim() || null,
          sort_order: idx,
        })),
      skills: skills.map((name, idx) => ({ name, sort_order: idx })),
    };

    setSavingStatus(nextStatus);
    try {
      const saved = savedId
        ? await api.resumes.update(savedId, {
            title: payload.title,
            target_role: payload.target_role,
            status: payload.status,
            full_name: payload.full_name,
            email: payload.email,
            phone: payload.phone,
            location: payload.location,
            linkedin_url: payload.linkedin_url,
            github_url: payload.github_url,
            website_url: payload.website_url,
            summary: payload.summary,
            experiences: payload.experiences,
            education: payload.education,
            skills: payload.skills,
          })
        : await api.resumes.create(payload);

      setSavedId(saved.id);
      setStatus(saved.status);

      if (nextStatus === 'generated') {
        toast({ title: 'Resume generated.' });
        setPreviewResume(saved);
      } else {
        toast({ title: 'Draft saved.' });
      }
    } catch (err) {
      setFormError(errorLabel(err));
    } finally {
      setSavingStatus(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Job Seeker', href: '/jobseeker/dashboard' },
          { label: 'Resumes', href: '/jobseeker/resumes' },
          { label: mode === 'create' && !savedId ? 'New Resume' : title || 'Edit Resume' },
        ]}
        title={mode === 'create' && !savedId ? 'New Resume' : title || 'Edit Resume'}
        subtitle="Fill in your details below, save as a draft, or generate an ATS-friendly PDF."
        actions={
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <Badge variant={status === 'generated' ? 'soft' : 'warn'}>
              {status === 'generated' ? 'Generated' : 'Draft'}
            </Badge>
            {savedId && (
              <>
                <Link
                  href={`/jobseeker/resumes/${savedId}/ats`}
                  className="fm-btn fm-btn--ghost fm-btn--sm"
                >
                  <Icon name="analytics" size={14} />
                  ATS Breakdown
                </Link>
                <Link
                  href={`/jobseeker/resumes/${savedId}/tailor`}
                  className="fm-btn fm-btn--ghost fm-btn--sm"
                >
                  <Icon name="readiness" size={14} />
                  Tailor
                </Link>
              </>
            )}
          </div>
        }
      />

      {formError && (
        <Banner>
          <strong>Could not save resume:</strong> {formError}
        </Banner>
      )}

      {/* Basic Details */}
      <Card>
        <h2 className="fm-display" style={{ margin: '0 0 16px', fontSize: 17, fontWeight: 700 }}>
          Resume details
        </h2>
        <div className="fm-row" style={{ gap: 16 }}>
          <div style={{ flex: '1 1 260px' }}>
            <label htmlFor="resume-title" style={labelStyle}>
              Resume Title *
            </label>
            <input
              id="resume-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Senior Frontend Engineer Resume"
              style={inputStyle}
            />
          </div>
          <div style={{ flex: '1 1 260px' }}>
            <label htmlFor="resume-target-role" style={labelStyle}>
              Target Role
            </label>
            <input
              id="resume-target-role"
              type="text"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="e.g. Full-Stack Engineer"
              style={inputStyle}
            />
          </div>
        </div>
      </Card>

      {/* Contact Information */}
      <Card>
        <h2 className="fm-display" style={{ margin: '0 0 16px', fontSize: 17, fontWeight: 700 }}>
          Contact information
        </h2>
        <div className="fm-row" style={{ gap: 16 }}>
          <div style={{ flex: '1 1 240px' }}>
            <label htmlFor="resume-full-name" style={labelStyle}>
              Full Name
            </label>
            <input
              id="resume-full-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Jane Doe"
              style={inputStyle}
            />
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <label htmlFor="resume-email" style={labelStyle}>
              Email
            </label>
            <input
              id="resume-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jane@example.com"
              style={inputStyle}
            />
          </div>
          <div style={{ flex: '1 1 200px' }}>
            <label htmlFor="resume-phone" style={labelStyle}>
              Phone
            </label>
            <input
              id="resume-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              style={inputStyle}
            />
          </div>
          <div style={{ flex: '1 1 220px' }}>
            <label htmlFor="resume-location" style={labelStyle}>
              Location
            </label>
            <input
              id="resume-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Bengaluru, India"
              style={inputStyle}
            />
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <label htmlFor="resume-linkedin" style={labelStyle}>
              LinkedIn URL
            </label>
            <input
              id="resume-linkedin"
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="https://linkedin.com/in/username"
              style={inputStyle}
            />
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <label htmlFor="resume-github" style={labelStyle}>
              GitHub URL
            </label>
            <input
              id="resume-github"
              type="url"
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              placeholder="https://github.com/username"
              style={inputStyle}
            />
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <label htmlFor="resume-website" style={labelStyle}>
              Website / Portfolio URL
            </label>
            <input
              id="resume-website"
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://janedoe.dev"
              style={inputStyle}
            />
          </div>
        </div>
      </Card>

      {/* Professional Summary */}
      <Card>
        <h2 className="fm-display" style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 700 }}>
          Professional summary
        </h2>
        <label htmlFor="resume-summary" className="fm-sr-only">
          Professional Summary
        </label>
        <textarea
          id="resume-summary"
          rows={4}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="Concise 2–4 sentence overview of your experience, core strengths, and impact…"
          style={{ ...inputStyle, minHeight: 100, resize: 'vertical' }}
        />
      </Card>

      {/* Work Experience */}
      <Card>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <h2 className="fm-display" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
            Work experience
          </h2>
          <Button variant="ghost" className="fm-btn--sm" onClick={addExperience}>
            <Icon name="add" size={14} />
            Add experience
          </Button>
        </div>

        {experiences.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>
            No experience added yet. Click &ldquo;Add experience&rdquo; to include roles and achievements.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {experiences.map((exp, idx) => (
              <div
                key={idx}
                style={{
                  border: '1px solid var(--fm-border)',
                  borderRadius: 'var(--fm-r-sm)',
                  padding: 16,
                  background: 'var(--fm-bg)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 12,
                  }}
                >
                  <strong style={{ fontSize: 13, color: 'var(--fm-ink)' }}>
                    Experience #{idx + 1}
                  </strong>
                  <Button
                    variant="ghost"
                    className="fm-btn--sm"
                    onClick={() => removeExperience(idx)}
                  >
                    <Icon name="delete" size={14} />
                    Remove
                  </Button>
                </div>

                <div className="fm-row" style={{ gap: 12 }}>
                  <div style={{ flex: '1 1 220px' }}>
                    <label style={labelStyle}>Job Title</label>
                    <input
                      type="text"
                      value={exp.job_title}
                      onChange={(e) => updateExperience(idx, { job_title: e.target.value })}
                      placeholder="Software Engineer"
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ flex: '1 1 220px' }}>
                    <label style={labelStyle}>Company</label>
                    <input
                      type="text"
                      value={exp.company}
                      onChange={(e) => updateExperience(idx, { company: e.target.value })}
                      placeholder="Acme Corp"
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ flex: '1 1 180px' }}>
                    <label style={labelStyle}>Location</label>
                    <input
                      type="text"
                      value={exp.location}
                      onChange={(e) => updateExperience(idx, { location: e.target.value })}
                      placeholder="Remote / Bengaluru"
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ flex: '1 1 150px' }}>
                    <label style={labelStyle}>Start Date</label>
                    <input
                      type="text"
                      value={exp.start_date}
                      onChange={(e) => updateExperience(idx, { start_date: e.target.value })}
                      placeholder="Jan 2023"
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ flex: '1 1 150px' }}>
                    <label style={labelStyle}>End Date</label>
                    <input
                      type="text"
                      disabled={exp.is_current}
                      value={exp.is_current ? 'Present' : exp.end_date}
                      onChange={(e) => updateExperience(idx, { end_date: e.target.value })}
                      placeholder="Dec 2024"
                      style={{
                        ...inputStyle,
                        opacity: exp.is_current ? 0.6 : 1,
                      }}
                    />
                  </div>
                </div>

                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    marginTop: 10,
                    fontSize: 13,
                    color: 'var(--fm-ink)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={exp.is_current}
                    onChange={(e) => updateExperience(idx, { is_current: e.target.checked })}
                  />
                  I currently work here
                </label>

                <div style={{ marginTop: 12 }}>
                  <label style={labelStyle}>Bullet Points (one per line)</label>
                  <textarea
                    rows={3}
                    value={exp.bulletsText}
                    onChange={(e) => updateExperience(idx, { bulletsText: e.target.value })}
                    placeholder={
                      'Built distributed API serving 50k RPS with 99.95% uptime.\nReduced checkout latency by 38% via query optimization.'
                    }
                    style={{ ...inputStyle, minHeight: 84, resize: 'vertical' }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Education */}
      <Card>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <h2 className="fm-display" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
            Education
          </h2>
          <Button variant="ghost" className="fm-btn--sm" onClick={addEducation}>
            <Icon name="add" size={14} />
            Add education
          </Button>
        </div>

        {education.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>
            No education added yet. Click &ldquo;Add education&rdquo; to include degrees or certifications.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {education.map((edu, idx) => (
              <div
                key={idx}
                style={{
                  border: '1px solid var(--fm-border)',
                  borderRadius: 'var(--fm-r-sm)',
                  padding: 16,
                  background: 'var(--fm-bg)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 12,
                  }}
                >
                  <strong style={{ fontSize: 13, color: 'var(--fm-ink)' }}>
                    Education #{idx + 1}
                  </strong>
                  <Button
                    variant="ghost"
                    className="fm-btn--sm"
                    onClick={() => removeEducation(idx)}
                  >
                    <Icon name="delete" size={14} />
                    Remove
                  </Button>
                </div>

                <div className="fm-row" style={{ gap: 12 }}>
                  <div style={{ flex: '1 1 200px' }}>
                    <label style={labelStyle}>Degree</label>
                    <input
                      type="text"
                      value={edu.degree}
                      onChange={(e) => updateEducation(idx, { degree: e.target.value })}
                      placeholder="B.Tech"
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ flex: '1 1 240px' }}>
                    <label style={labelStyle}>Institution</label>
                    <input
                      type="text"
                      value={edu.institution}
                      onChange={(e) => updateEducation(idx, { institution: e.target.value })}
                      placeholder="IIT Bombay"
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ flex: '1 1 200px' }}>
                    <label style={labelStyle}>Field of Study</label>
                    <input
                      type="text"
                      value={edu.field_of_study}
                      onChange={(e) => updateEducation(idx, { field_of_study: e.target.value })}
                      placeholder="Computer Science"
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ flex: '1 1 110px' }}>
                    <label style={labelStyle}>Start Year</label>
                    <input
                      type="number"
                      value={edu.start_year}
                      onChange={(e) => updateEducation(idx, { start_year: e.target.value })}
                      placeholder="2019"
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ flex: '1 1 110px' }}>
                    <label style={labelStyle}>End Year</label>
                    <input
                      type="number"
                      value={edu.end_year}
                      onChange={(e) => updateEducation(idx, { end_year: e.target.value })}
                      placeholder="2023"
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ flex: '1 1 130px' }}>
                    <label style={labelStyle}>Grade / CGPA</label>
                    <input
                      type="text"
                      value={edu.grade}
                      onChange={(e) => updateEducation(idx, { grade: e.target.value })}
                      placeholder="8.9 CGPA"
                      style={inputStyle}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Skills */}
      <Card>
        <h2 className="fm-display" style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 700 }}>
          Skills
        </h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <input
            type="text"
            value={skillInput}
            onChange={(e) => setSkillInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addSkill();
              }
            }}
            placeholder="Add skills (comma-separated, e.g. TypeScript, React, PostgreSQL)"
            style={{ ...inputStyle, flex: '1 1 280px' }}
          />
          <Button variant="ghost" onClick={addSkill}>
            <Icon name="add" size={16} />
            Add
          </Button>
        </div>
        {skills.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
            {skills.map((skill, idx) => (
              <span
                key={`${skill}-${idx}`}
                className="fm-badge fm-badge--neutral"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px' }}
              >
                {skill}
                <button
                  type="button"
                  onClick={() => removeSkill(idx)}
                  aria-label={`Remove ${skill}`}
                  style={{
                    border: 0,
                    background: 'transparent',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'inline-flex',
                    color: 'var(--fm-muted)',
                  }}
                >
                  <Icon name="close" size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
      </Card>

      {/* Sticky-style bottom action bar */}
      <Card>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <Link href="/jobseeker/resumes" className="fm-btn fm-btn--ghost">
            Back to Resumes
          </Link>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Button
              variant="ghost"
              loading={savingStatus === 'draft'}
              disabled={savingStatus !== null}
              onClick={() => handleSave('draft')}
            >
              Save Draft
            </Button>
            <Button
              variant="primary"
              loading={savingStatus === 'generated'}
              disabled={savingStatus !== null}
              onClick={() => handleSave('generated')}
            >
              <Icon name="documents" size={16} />
              Generate Resume
            </Button>
          </div>
        </div>
      </Card>

      <ResumePdfPreviewModal
        open={Boolean(previewResume)}
        onOpenChange={(open) => {
          if (!open) setPreviewResume(null);
        }}
        resume={previewResume}
      />
    </div>
  );
}
