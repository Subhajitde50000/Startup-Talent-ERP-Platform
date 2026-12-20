'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  CareerJobCard,
  Pagination,
  ResourceState,
  Unavailable,
  api,
  lifecycle,
  useCareerResource,
} from '@/components/career-data';
import { useAuth } from '@/lib/auth-context';
import {
  AppShell,
  Avatar,
  Badge,
  Button,
  Card,
  FilterChips,
  Icon,
  PageHeader,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { ReportIssueModal } from '@/components/report-issue-modal';
import { JobSeekerCompanySkeletonContent } from './loading';

type CompanyTab = 'Overview' | 'Open Jobs' | 'Culture & Benefits' | 'Hiring Process';

interface CompanyRecord {
  id: string;
  name: string;
  logo?: string | null;
  verified?: boolean;
  stage?: string;
  sector?: string;
  summary?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  founded_year?: number | string | null;
  website?: string | null;
  open_jobs_count?: number;
}

function CompanyProfileContent() {
  const params = useParams();
  const { toast } = useToast();
  const rawId = typeof params?.companyId === 'string' ? params.companyId : '';
  const { user } = useAuth() as unknown as { user: unknown };

  const resource = useCareerResource(`company:${rawId}`, (signal: AbortSignal) =>
    api.careers.company(rawId, Boolean(user), signal)
  );

  const [offset, setOffset] = useState(0);
  const jobsResource = useCareerResource(`company-jobs:${rawId}:${offset}`, (signal: AbortSignal) =>
    api.careers.jobs({ org_id: rawId, limit: 20, offset }, Boolean(user), signal)
  );

  const companyData = resource.data as CompanyRecord | null | undefined;
  const company = companyData
    ? {
        ...companyData,
        industry: companyData.sector || 'Not provided',
        location:
          [companyData.city, companyData.region, companyData.country]
            .filter(Boolean)
            .join(', ') || 'Not provided',
        stageLabel:
          (companyData.stage && (lifecycle as Record<string, string>)[companyData.stage]) ||
          'Not provided',
        founded: companyData.founded_year || 'Not provided',
      }
    : null;

  const [tab, setTab] = useState<CompanyTab>('Overview');
  const [copied, setCopied] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const openJobs = jobsResource.data?.items || [];

  const handleShare = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (!company) {
    return (
      <AppShell role="jobseeker">
        <ResourceState resource={resource} />
      </AppShell>
    );
  }

  return (
    <AppShell role="jobseeker">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Job Seeker', href: '/jobseeker/dashboard' },
            { label: 'Jobs', href: '/jobseeker/jobs' },
            { label: company.name },
          ]}
          title={company.name}
          subtitle={company.summary || 'No company summary provided.'}
          actions={
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Button variant="light" onClick={handleShare}>
                <Icon name={copied ? 'done' : 'integrations'} size={14} />
                <span>{copied ? 'Copied' : 'Share'}</span>
              </Button>
              {Boolean(user) && (
                <Button variant="ghost" onClick={() => setReportOpen(true)}>
                  <Icon name="warning" size={14} />
                  <span>Report</span>
                </Button>
              )}
              <Link href="/jobseeker/jobs">
                <Button variant="ghost">Back to Jobs</Button>
              </Link>
            </div>
          }
        />

        {/* Hero Company Summary */}
        <Card variant="hero">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
              <Avatar name={company.logo || company.name} size={56} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  {company.verified && <Badge variant="soft">Verified Employer</Badge>}
                  {company.stageLabel && <Badge variant="neutral">{company.stageLabel}</Badge>}
                  <Badge variant="neutral">Following unavailable</Badge>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 12, opacity: 0.9 }}>
                  <span>{company.industry}</span>
                  <span>·</span>
                  <span>{company.location}</span>
                  <span>·</span>
                  <span>Team size not provided</span>
                  <span>·</span>
                  <span>Founded {company.founded}</span>
                  {company.website && /^https?:\/\//i.test(company.website) && (
                    <>
                      <span>·</span>
                      <a
                        href={company.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}
                      >
                        Website
                      </a>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Navigation Tabs */}
        <div>
          <FilterChips
            options={[
              { value: 'Overview', label: 'Overview' },
              {
                value: 'Open Jobs',
                label: 'Open Jobs',
                count: company.open_jobs_count,
              },
              { value: 'Culture & Benefits', label: 'Culture & Benefits' },
              { value: 'Hiring Process', label: 'Hiring Process' },
            ]}
            value={tab}
            onChange={(v) => setTab(v as CompanyTab)}
            ariaLabel="Company sections"
          />
        </div>

        {/* Tab 1: Overview */}
        {tab === 'Overview' && (
          <div className="fm-row">
            <div className="fm-col-8" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <Card>
                <h2 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  About {company.name}
                </h2>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                  {company.summary || 'No company summary provided.'}
                </p>
              </Card>

              <Card>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 12,
                  }}
                >
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Open Roles
                  </h2>
                  <Button variant="sm" onClick={() => setTab('Open Jobs')}>
                    View all ({company.open_jobs_count ?? 0})
                  </Button>
                </div>
                <ResourceState
                  resource={jobsResource}
                  empty={!openJobs.length}
                  emptyLabel="No current openings."
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {openJobs.slice(0, 3).map((job) => (
                    <CareerJobCard key={job.id} job={job} />
                  ))}
                </div>
              </Card>
            </div>

            <div className="fm-col-4">
              <Card>
                <h2 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Company Highlights
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      paddingBottom: 8,
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <span style={{ color: 'var(--text-muted)' }}>Startup Stage</span>
                    <strong style={{ color: 'var(--text-primary)' }}>{company.stageLabel}</strong>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      paddingBottom: 8,
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <span style={{ color: 'var(--text-muted)' }}>Verified Mentorship</span>
                    <span style={{ color: '#286749', fontWeight: 600 }}>Not available</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Headquarters</span>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{company.location}</span>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        )}

        {/* Tab 2: Open Jobs */}
        {tab === 'Open Jobs' && (
          <Card>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                marginBottom: 14,
              }}
            >
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                All Open Positions ({company.open_jobs_count ?? 0})
              </h2>
              <Link href="/jobseeker/jobs">
                <Button variant="light">
                  <span>Explore All Platform Jobs</span>
                  <Icon name="next" size={14} />
                </Button>
              </Link>
            </div>

            <ResourceState
              resource={jobsResource}
              empty={!openJobs.length}
              emptyLabel="No current openings."
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {openJobs.map((job) => (
                <CareerJobCard key={job.id} job={job} />
              ))}
            </div>
            <Pagination page={jobsResource.data} onChange={setOffset} />
          </Card>
        )}

        {tab === 'Culture & Benefits' && (
          <Unavailable>Company-wide culture &amp; benefits</Unavailable>
        )}
        {tab === 'Hiring Process' && (
          <Unavailable>Company hiring process</Unavailable>
        )}

        <ReportIssueModal
          open={reportOpen}
          onOpenChange={setReportOpen}
          title={`Report ${company.name}`}
          description="Submit this organization to Trust & Safety. Your identity is never shared."
          detailsPlaceholder="Describe the concern, dates, and any relevant context…"
          target={{
            mode: 'user_report',
            targetType: 'organization',
            targetId: company.id,
          }}
          onSubmitted={() => {
            toast({ title: 'Report submitted for Trust & Safety review.' });
          }}
        />
      </div>
    </AppShell>
  );
}

export default function CompanyProfilePage() {
  return (
    <ToastProvider>
      <Suspense fallback={<JobSeekerCompanySkeletonContent />}>
        <CompanyProfileContent />
      </Suspense>
    </ToastProvider>
  );
}
