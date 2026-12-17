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
import { dateLabel, errorLabel, useCareerResource, useCareerSearch } from '@/components/career-data';
import {
  resumesApi,
  type ResumeMode,
  type ResumeSort,
  type ResumeSummary,
} from '@/lib/api/resumes';
import { ResumeCardPreview } from '@/components/resumes/ResumeCardPreview';
import { ResumesHubSkeletonContent } from './loading';

type ModeFilter = 'all' | ResumeMode;

function ResumesHubContent() {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const debouncedSearch = useCareerSearch(search);
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [templateFilter, setTemplateFilter] = useState<string>('all');
  const [sort, setSort] = useState<ResumeSort>('updated_at_desc');

  const [deleteTarget, setDeleteTarget] = useState<ResumeSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const templates = useCareerResource('resumes:templates', (signal) =>
    resumesApi.templates(signal)
  );
  const resumes = useCareerResource(
    `resumes:list:${debouncedSearch}:${modeFilter}:${templateFilter}:${sort}`,
    (signal) =>
      resumesApi.list(
        {
          search: debouncedSearch.trim() || undefined,
          mode: modeFilter === 'all' ? undefined : modeFilter,
          template: templateFilter === 'all' ? undefined : templateFilter,
          sort,
          limit: 50,
        },
        signal
      )
  );

  const items = resumes.data?.items || [];
  const templateItems = templates.data?.items || [];

  const handleSetDefault = async (item: ResumeSummary) => {
    setBusyId(item.id);
    try {
      await resumesApi.setDefault(item.id);
      toast({ title: `"${item.title}" set as primary resume.` });
      resumes.reload();
    } catch (err) {
      toast({ variant: 'warn', title: 'Could not set primary', description: errorLabel(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleShareToggle = async (item: ResumeSummary) => {
    setBusyId(item.id);
    try {
      if (item.share_token) {
        await resumesApi.revokeShare(item.id);
        toast({ title: 'Share link revoked.' });
      } else {
        const res = await resumesApi.share(item.id);
        const url =
          typeof window !== 'undefined' ? `${window.location.origin}${res.share_path}` : res.share_path;
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          await navigator.clipboard.writeText(url);
        }
        toast({ title: 'Public share link copied to clipboard.' });
      }
      resumes.reload();
    } catch (err) {
      toast({ variant: 'warn', title: 'Share action failed', description: errorLabel(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await resumesApi.remove(deleteTarget.id);
      toast({ title: 'Resume deleted.' });
      setDeleteTarget(null);
      resumes.reload();
    } catch (err) {
      toast({ variant: 'warn', title: 'Could not delete resume', description: errorLabel(err) });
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
        subtitle="Create ATS-safe resumes with RenderCV templates, live PDF preview, and job-tailored versions."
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
          <div style={{ flex: '1 1 240px', maxWidth: 340 }}>
            <SearchPill
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, role, or company…"
              aria-label="Search resumes"
            />
          </div>

          <FilterChips
            value={modeFilter}
            onChange={(val) => setModeFilter(val as ModeFilter)}
            options={[
              { value: 'all', label: 'All Modes' },
              { value: 'candidate', label: 'Standard' },
              { value: 'tailored', label: 'Tailored' },
            ]}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <select
              aria-label="Filter by template"
              value={templateFilter}
              onChange={(e) => setTemplateFilter(e.target.value)}
              style={{
                minHeight: 36,
                padding: '6px 10px',
                borderRadius: 'var(--fm-r-sm)',
                border: '1px solid var(--fm-border)',
                background: 'var(--fm-surface)',
                color: 'var(--fm-ink)',
                fontSize: 13,
              }}
            >
              <option value="all">All templates</option>
              {templateItems.map((tpl) => (
                <option key={tpl.name} value={tpl.name}>
                  {tpl.display_name}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort resumes"
              value={sort}
              onChange={(e) => setSort(e.target.value as ResumeSort)}
              style={{
                minHeight: 36,
                padding: '6px 10px',
                borderRadius: 'var(--fm-r-sm)',
                border: '1px solid var(--fm-border)',
                background: 'var(--fm-surface)',
                color: 'var(--fm-ink)',
                fontSize: 13,
              }}
            >
              <option value="updated_at_desc">Recently updated</option>
              <option value="updated_at_asc">Oldest updated</option>
              <option value="created_at_desc">Newest created</option>
              <option value="title_asc">Title (A–Z)</option>
            </select>
          </div>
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
            title={
              debouncedSearch || modeFilter !== 'all' || templateFilter !== 'all'
                ? 'No matching resumes'
                : 'No resumes yet'
            }
            description={
              debouncedSearch || modeFilter !== 'all' || templateFilter !== 'all'
                ? 'Try clearing your search or filters.'
                : 'Pre-fill a clean, ATS-safe resume from your Forma profile or start fresh.'
            }
            actionLabel="New Resume"
            actionHref="/jobseeker/resumes/new"
          />
        </Card>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
            gap: 16,
          }}
        >
          {items.map((item) => (
            <Card
              key={item.id}
              style={{
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <ResumeCardPreview
                resumeId={item.id}
                template={item.template}
                title={item.title}
                openOnClick
              />
              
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
                      {[item.target_role, item.target_company].filter(Boolean).join(' · ') ||
                        'General resume'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' }}>
                    {item.is_default && <Badge variant="soft">Primary</Badge>}
                    <Badge variant={item.mode === 'tailored' ? 'warn' : 'neutral'}>
                      {item.mode === 'tailored' ? 'Tailored' : 'Standard'}
                    </Badge>
                  </div>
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
                  <span>Template: {item.template}</span>
                  <span>· Updated {dateLabel(item.updated_at)}</span>
                  {item.ats_score != null && <span>· ATS {item.ats_score}%</span>}
                </div>
              </div>

              

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <Link
                  href={`/jobseeker/resumes/${item.id}`}
                  className="fm-btn fm-btn--primary fm-btn--sm"
                >
                  <Icon name="edit" size={14} />
                  Open Editor
                </Link>
                {!item.is_default && (
                  <Button
                    variant="ghost"
                    className="fm-btn--sm"
                    loading={busyId === item.id}
                    onClick={() => void handleSetDefault(item)}
                  >
                    Set Primary
                  </Button>
                )}
                <Button
                  variant="ghost"
                  className="fm-btn--sm"
                  loading={busyId === item.id}
                  onClick={() => void handleShareToggle(item)}
                >
                  <Icon name="integrations" size={14} />
                  {item.share_token ? 'Revoke Share' : 'Share'}
                </Button>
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

      <Modal
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete resume"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}"?`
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
              onClick={() => void handleConfirmDelete()}
            >
              <Icon name="delete" size={14} />
              Delete resume
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>
          Any shared link for this resume will stop working immediately.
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
