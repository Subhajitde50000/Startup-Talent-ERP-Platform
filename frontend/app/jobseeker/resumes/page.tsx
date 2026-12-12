'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  FilterChips,
  Icon,
  Modal,
  PageHeader,
  SearchPill,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import {
  api,
  dateLabel,
  errorLabel,
  useCareerResource,
  useCareerSearch,
} from '@/components/career-data';
import { ResumePdfPreviewModal } from '@/components/resume-pdf-preview-modal';
import type { ResumeListItem, ResumeRead, ResumeStatus } from '@/lib/api/client';
import { ResumesHubSkeletonContent } from './loading';

type StatusFilter = 'all' | ResumeStatus;

function ResumesHubContent() {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const debouncedSearch = useCareerSearch(search);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [previewResume, setPreviewResume] = useState<ResumeRead | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ResumeListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const resumes = useCareerResource(
    `resumes:hub:${debouncedSearch}:${statusFilter}`,
    (signal) =>
      api.resumes.list(
        {
          search: debouncedSearch.trim() || undefined,
          status: statusFilter === 'all' ? undefined : statusFilter,
          sort: 'updated_at_desc',
          limit: 50,
        },
        signal
      )
  );

  const items = resumes.data?.items || [];

  const handleView = async (resumeId: string) => {
    setLoadingPreviewId(resumeId);
    try {
      const full = await api.resumes.get(resumeId);
      setPreviewResume(full);
    } catch (err) {
      toast({
        variant: 'warn',
        title: 'Could not load resume preview',
        description: errorLabel(err),
      });
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.resumes.remove(deleteTarget.id);
      toast({ title: 'Resume deleted.' });
      setDeleteTarget(null);
      resumes.reload();
    } catch (err) {
      toast({
        variant: 'warn',
        title: 'Could not delete resume',
        description: errorLabel(err),
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Job Seeker', href: '/jobseeker/dashboard' },
          { label: 'Resumes' },
        ]}
        title="Resumes"
        subtitle="Create ATS-ready resumes, run scans, and tailor versions for specific roles."
        actions={
          <Link href="/jobseeker/resumes/new" className="fm-btn fm-btn--primary">
            <Icon name="add" size={16} />
            New Resume
          </Link>
        }
      />

      <Card>
        <div
          className="fm-row"
          style={{ alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
        >
          <div style={{ flex: '1 1 260px', maxWidth: 360 }}>
            <SearchPill
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title or target role…"
              aria-label="Search resumes"
            />
          </div>
          <FilterChips
            value={statusFilter}
            onChange={(val) => setStatusFilter(val as StatusFilter)}
            options={[
              { value: 'all', label: 'All' },
              { value: 'draft', label: 'Draft' },
              { value: 'generated', label: 'Generated' },
            ]}
          />
        </div>
      </Card>

      {resumes.loading ? (
        <ResumesHubSkeletonContent />
      ) : resumes.error ? (
        <Banner
          action={
            <Button variant="ghost" className="fm-btn--sm" onClick={resumes.reload}>
              Retry
            </Button>
          }
        >
          <strong>Could not load resumes:</strong> {errorLabel(resumes.error)}
        </Banner>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon="documents"
            title={debouncedSearch || statusFilter !== 'all' ? 'No matching resumes' : 'No resumes yet'}
            description={
              debouncedSearch || statusFilter !== 'all'
                ? 'Try clearing your search or status filter.'
                : 'Build a clean, ATS-friendly resume from your profile or from scratch.'
            }
            actionLabel="New Resume"
            actionHref="/jobseeker/resumes/new"
          />
        </Card>
      ) : (
        <div className="fm-row" style={{ gap: 16 }}>
          {items.map((item) => (
            <Card
              key={item.id}
              style={{
                flex: '1 1 360px',
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <h2
                      className="fm-display"
                      style={{
                        margin: 0,
                        fontSize: 17,
                        fontWeight: 700,
                        color: 'var(--fm-ink)',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {item.title}
                    </h2>
                    <p
                      style={{
                        margin: '4px 0 0',
                        fontSize: 13,
                        color: 'var(--fm-muted)',
                      }}
                    >
                      {item.target_role || 'No target role set'}
                    </p>
                  </div>
                  <Badge variant={item.status === 'generated' ? 'soft' : 'warn'}>
                    {item.status === 'generated' ? 'Generated' : 'Draft'}
                  </Badge>
                </div>

                <div
                  style={{
                    marginTop: 12,
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 10,
                    fontSize: 12,
                    color: 'var(--fm-muted)',
                  }}
                >
                  <span>Updated {dateLabel(item.updated_at)}</span>
                  <span>· {item.experience_count} exp</span>
                  <span>· {item.skill_count} skills</span>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <Button
                  variant="primary"
                  className="fm-btn--sm"
                  loading={loadingPreviewId === item.id}
                  onClick={() => handleView(item.id)}
                >
                  <Icon name="openElsewhere" size={14} />
                  View
                </Button>
                <Link
                  href={`/jobseeker/resumes/${item.id}`}
                  className="fm-btn fm-btn--ghost fm-btn--sm"
                >
                  <Icon name="edit" size={14} />
                  Edit
                </Link>
                <Link
                  href={`/jobseeker/resumes/${item.id}/ats`}
                  className="fm-btn fm-btn--ghost fm-btn--sm"
                >
                  <Icon name="analytics" size={14} />
                  ATS Breakdown
                </Link>
                <Link
                  href={`/jobseeker/resumes/${item.id}/tailor`}
                  className="fm-btn fm-btn--ghost fm-btn--sm"
                >
                  <Icon name="readiness" size={14} />
                  Tailor
                </Link>
                <Button
                  variant="ghost"
                  className="fm-btn--sm"
                  onClick={() => setDeleteTarget(item)}
                  aria-label={`Delete ${item.title}`}
                >
                  <Icon name="delete" size={14} />
                  Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ResumePdfPreviewModal
        open={Boolean(previewResume)}
        onOpenChange={(open) => {
          if (!open) setPreviewResume(null);
        }}
        resume={previewResume}
      />

      <Modal
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete resume"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}"? This action cannot be undone.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="ghost"
              className="fm-btn--sm"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="dark"
              className="fm-btn--sm"
              loading={deleting}
              onClick={handleConfirmDelete}
            >
              <Icon name="delete" size={14} />
              Delete resume
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>
          Any shared link for this resume will also stop working once deleted.
        </p>
      </Modal>
    </div>
  );
}

export default function JobSeekerResumesPage() {
  return (
    <ToastProvider>
      <AppShell role="jobseeker">
        <Suspense fallback={<ResumesHubSkeletonContent />}>
          <ResumesHubContent />
        </Suspense>
      </AppShell>
    </ToastProvider>
  );
}
