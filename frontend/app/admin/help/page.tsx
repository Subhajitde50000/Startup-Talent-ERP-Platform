'use client';

/**
 * Step 15h: the admin help library — public help articles and internal
 * staff runbooks from /admin/help/articles (analyst and above read). Topic
 * counts come from the server's `counts.by_topic`; writing articles is a
 * manager action on the API and has no editor on this page yet.
 */
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import RoleGuard from '@/components/role-guard';
import { useAdminAuth } from '@/lib/auth-context';
import { api, ApiError } from '@/lib/api/client';
import type { IconName } from '@/lib/icons';
import { fmtCount, fmtDateTime } from '../users/format';
import { ReasonDrawer, type ReasonSubmitValues } from '@/components/ui/ReasonDrawer';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  Drawer,
  EmptyState,
  Icon,
  PageHeader,
  SkeletonRow,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { AdminHelpSkeletonContent } from './loading';

interface HelpTopic {
  key: string;
  label: string;
  icon: IconName;
  desc: string;
}

interface QuickLink {
  label: string;
  href: string;
  icon: IconName;
  badge: string;
}

interface HelpArticleSummary {
  id: string;
  slug: string;
  title: string;
  internal?: boolean;
  status: string;
  updated_at: string;
  updated_by?: { display_name?: string | null } | null;
}

interface HelpArticleDetail extends HelpArticleSummary {
  audience?: string | null;
  topic?: string | null;
  summary?: string | null;
  body?: string | null;
}

interface HelpListResponse {
  items: HelpArticleSummary[];
  total: number;
  counts?: {
    by_topic?: Record<string, number>;
  };
}

type HelpArticleCreateBody = Parameters<typeof api.admin.help.create>[0];
type HelpArticleUpdateBody = Parameters<typeof api.admin.help.update>[1];
type ArticleAudience = NonNullable<HelpArticleCreateBody['audience']>;

const AUDIENCE_OPTIONS: { value: '' | ArticleAudience; label: string }[] = [
  { value: '', label: 'Everyone (all public roles)' },
  { value: 'startup', label: 'Startup' },
  { value: 'mentor', label: 'Mentor' },
  { value: 'investor', label: 'Investor' },
  { value: 'jobseeker', label: 'Job seeker' },
  { value: 'employer', label: 'Employer' },
  { value: 'admin', label: 'Internal staff runbook (admin only)' },
];

function slugifyTitle(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function fieldErrorsFrom(err: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const details = (err as { details?: unknown })?.details;
  if (Array.isArray(details)) {
    for (const d of details) {
      const item = d as { loc?: unknown[]; msg?: string };
      const key = item.loc?.[item.loc.length - 1];
      if (typeof key === 'string' && item.msg) out[key] = item.msg;
    }
  }
  return out;
}

const AdminRoleGuard = RoleGuard as unknown as React.ComponentType<{
  adminLevel?: string;
  children: React.ReactNode;
}>;

const RECENT = 8;
const TOPIC_PAGE = 50;

const HELP_TOPICS: HelpTopic[] = [
  {
    key: 'getting-started',
    label: 'Console Onboarding & Tour',
    icon: 'manual',
    desc: 'First week checklist, console tour, hardware key setup, data masking and auditing.',
  },
  {
    key: 'runbooks',
    label: 'Operational Incident Runbooks',
    icon: 'warning',
    desc: 'Severity ladders, provider outage playbooks, failover triggers, and rollback checklists.',
  },
  {
    key: 'moderation',
    label: 'Moderation Decision Trees',
    icon: 'moderation',
    desc: 'Policy enforcement guidance, scam indicators, take-down protocols, and appeal rubrics.',
  },
  {
    key: 'verification',
    label: 'Entity Verification Manual',
    icon: 'trust',
    desc: 'Checklists, evidence thresholds, corporate registry lookups, and dual-review rules.',
  },
  {
    key: 'money',
    label: 'Financial Controls & Payouts',
    icon: 'commitments',
    desc: 'Maker-checker procedures, payout batches, refund approvals, and settlement reconciliation.',
  },
  {
    key: 'compliance',
    label: 'Statutory Compliance & DPDP',
    icon: 'policies',
    desc: 'Data-rights request fulfillment, regulatory hold procedures, and breach notification clocks.',
  },
];

const QUICK_LINKS: QuickLink[] = [
  { label: 'Admin User Manual', href: '/admin/manual', icon: 'manual', badge: 'Manual' },
  { label: 'System Status & Incidents', href: '/admin/system', icon: 'warning', badge: 'System' },
  { label: 'Escalation Directory', href: '/admin/settings', icon: 'settings', badge: 'Settings' },
  { label: 'On-Call Telemetry', href: '/admin/system', icon: 'system', badge: 'System' },
  { label: 'Audit Trail Registry', href: '/admin/audit', icon: 'documents', badge: 'Audit' },
];

function audienceText(a?: string | null): string {
  if (a === 'admin') return 'Internal runbook';
  if (a) return `For ${a === 'jobseeker' ? 'job seekers' : `${a}s`}`;
  return 'Everyone';
}

function HelpLibrary() {
  const { toast } = useToast();
  const adminAuth = useAdminAuth() as unknown as {
    hasLevel?: (level: string) => boolean;
  } | null;
  const canManage = adminAuth?.hasLevel?.('manager') ?? false;

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [page, setPage] = useState<HelpListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedTopic, setSelectedTopic] = useState<HelpTopic | null>(null);
  const [topicPage, setTopicPage] = useState<HelpListResponse | null>(null);
  const [topicError, setTopicError] = useState('');
  const [articleId, setArticleId] = useState<string | null>(null);
  const [article, setArticle] = useState<HelpArticleDetail | null>(null);
  const [articleError, setArticleError] = useState('');

  const [editorMode, setEditorMode] = useState<
    { mode: 'create' } | { mode: 'edit'; article: HelpArticleDetail } | null
  >(null);
  const [statusAction, setStatusAction] = useState<'published' | 'archived' | 'draft' | null>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [formTopic, setFormTopic] = useState('');
  const [formAudience, setFormAudience] = useState<'' | ArticleAudience>('');
  const [formSummary, setFormSummary] = useState('');
  const [formBody, setFormBody] = useState('');
  const [formStatus, setFormStatus] = useState<'draft' | 'published' | 'archived'>('draft');
  const [formReason, setFormReason] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const reload = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    const t = setTimeout(() => setSearchQuery(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.admin.help
      .list({ q: searchQuery || undefined, limit: searchQuery ? 20 : RECENT }, controller.signal)
      .then((res) => setPage(res as HelpListResponse))
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Could not load the help library.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [searchQuery, reloadKey]);

  useEffect(() => {
    if (!selectedTopic) return undefined;
    const controller = new AbortController();
    setTopicPage(null);
    setTopicError('');
    api.admin.help
      .list({ topic: selectedTopic.key, limit: TOPIC_PAGE }, controller.signal)
      .then((res) => setTopicPage(res as HelpListResponse))
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setTopicError(err instanceof Error ? err.message : 'Could not load this topic.');
        }
      });
    return () => controller.abort();
  }, [selectedTopic, reloadKey]);

  useEffect(() => {
    if (!articleId) return undefined;
    const controller = new AbortController();
    setArticle(null);
    setArticleError('');
    api.admin.help
      .get(articleId, controller.signal)
      .then((res) => setArticle(res as HelpArticleDetail))
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setArticleError(err instanceof Error ? err.message : 'Could not load this article.');
        }
      });
    return () => controller.abort();
  }, [articleId]);

  const openCreate = () => {
    setFormTitle('');
    setFormSlug('');
    setSlugTouched(false);
    setFormTopic(selectedTopic?.key || '');
    setFormAudience('');
    setFormSummary('');
    setFormBody('');
    setFormStatus('published');
    setFormReason('');
    setFormErrors({});
    setFormError('');
    setEditorMode({ mode: 'create' });
  };

  const openEdit = (target: HelpArticleDetail) => {
    setFormTitle(target.title);
    setFormSlug(target.slug);
    setSlugTouched(true);
    setFormTopic(target.topic || '');
    setFormAudience((target.audience || '') as '' | ArticleAudience);
    setFormSummary(target.summary || '');
    setFormBody(target.body || '');
    setFormStatus(target.status as 'draft' | 'published' | 'archived');
    setFormReason('');
    setFormErrors({});
    setFormError('');
    setEditorMode({ mode: 'edit', article: target });
  };

  const submitEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editorMode || saving) return;

    const nextErrs: Record<string, string> = {};
    if (formTitle.trim().length < 3) nextErrs.title = 'Title must be at least 3 characters.';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(formSlug.trim()) || formSlug.trim().length < 3) {
      nextErrs.slug = 'Slug must be 3+ lowercase letters, numbers, and hyphens.';
    }
    if (formStatus === 'published' && !formBody.trim()) {
      nextErrs.body = 'Published articles require body content.';
    }
    if (formReason.trim().length < 3) {
      nextErrs.reason = 'Audit reason must be at least 3 characters.';
    }
    if (Object.keys(nextErrs).length > 0) {
      setFormErrors(nextErrs);
      return;
    }

    setSaving(true);
    setFormErrors({});
    setFormError('');
    try {
      if (editorMode.mode === 'create') {
        const created = await api.admin.help.create({
          title: formTitle.trim(),
          slug: formSlug.trim(),
          topic: formTopic.trim() || null,
          audience: formAudience || null,
          summary: formSummary.trim() || null,
          body: formBody.trim() || null,
          status: formStatus === 'archived' ? 'draft' : formStatus,
          reason: formReason.trim(),
        });
        toast({ title: 'Article created', description: created.title });
        setEditorMode(null);
        setArticle(created as HelpArticleDetail);
        setArticleId(created.id);
        reload();
      } else {
        const payload: HelpArticleUpdateBody = {
          title: formTitle.trim(),
          slug: formSlug.trim(),
          topic: formTopic.trim() || null,
          audience: formAudience || null,
          summary: formSummary.trim() || null,
          body: formBody.trim() || null,
          status: formStatus,
          reason: formReason.trim(),
        };
        const updated = await api.admin.help.update(editorMode.article.id, payload);
        toast({ title: 'Article updated', description: updated.title });
        setEditorMode(null);
        setArticle(updated as HelpArticleDetail);
        reload();
      }
    } catch (err) {
      const fields = fieldErrorsFrom(err);
      setFormErrors(fields);
      if (Object.keys(fields).length === 0) {
        setFormError(err instanceof ApiError ? err.message : 'Could not save the article.');
      }
    } finally {
      setSaving(false);
    }
  };

  const submitStatusChange = async ({ reason }: ReasonSubmitValues) => {
    if (!article || !statusAction) return;
    const updated = await api.admin.help.update(article.id, {
      status: statusAction,
      reason,
    });
    setArticle(updated as HelpArticleDetail);
    setStatusAction(null);
    reload();
    toast({
      title:
        statusAction === 'published'
          ? 'Article published'
          : statusAction === 'archived'
            ? 'Article archived'
            : 'Moved to draft',
      description: updated.title,
    });
  };

  const handleRefresh = useCallback(() => {
    setReloadKey((k) => k + 1);
    toast({ title: 'Help library refreshed' });
  }, [toast]);

  const filteredTopics = useMemo(() => {
    if (!searchQuery) return HELP_TOPICS;
    const q = searchQuery.toLowerCase();
    return HELP_TOPICS.filter(
      (t) => t.label.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const byTopic = page?.counts?.by_topic || {};
  const articles = page?.items || [];

  return (
    <AppShell role="admin">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Admin', href: '/admin' },
            { label: 'Help & Runbooks' },
          ]}
          title="Administrative Runbooks & Guides"
          subtitle="Internal procedures, incident escalation playbooks, compliance guidelines, and operational checklists."
          actions={
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="light" onClick={handleRefresh}>
                Sync
              </Button>
              {canManage && (
                <Button variant="primary" onClick={openCreate}>
                  New Article
                </Button>
              )}
            </div>
          }
        />

        {/* Featured Admin User Manual Hero */}
        <Card variant="hero">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  background: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  flexShrink: 0,
                }}
              >
                <Icon name="manual" size={22} />
              </span>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>
                  Official Admin Portal User Manual (PDF &amp; Interactive)
                </div>
                <div style={{ fontSize: 13, opacity: 0.85, marginTop: 2 }}>
                  Operational reference for the admin console modules, SOP workflows, and statutory DPDP/RBI guidelines.
                </div>
              </div>
            </div>
            <Link href="/admin/manual">
              <Button variant="primary">Open User Manual</Button>
            </Link>
          </div>
        </Card>

        {/* Quick Links */}
        <div className="fm-row">
          {QUICK_LINKS.map((ql) => (
            <div key={ql.label} className="fm-col-4">
              <Link href={ql.href} style={{ textDecoration: 'none', display: 'block' }}>
                <Card>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <Icon name={ql.icon} size={16} />
                      <span
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: 'var(--text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {ql.label}
                      </span>
                    </div>
                    <Badge variant="neutral">{ql.badge}</Badge>
                  </div>
                </Card>
              </Link>
            </div>
          ))}
        </div>

        {/* Search Bar */}
        <Card>
          <div style={{ position: 'relative', maxWidth: 460 }}>
            <label htmlFor="help-search-input" className="fm-sr-only">
              Search runbooks
            </label>
            <input
              id="help-search-input"
              type="search"
              className="fm-input"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search runbooks, error codes, procedures…"
              style={{ paddingLeft: 36 }}
            />
            <span
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
                pointerEvents: 'none',
                display: 'inline-flex',
              }}
            >
              <Icon name="search" size={16} />
            </span>
          </div>
        </Card>

        {/* Topics Grid */}
        <div className="fm-row">
          {filteredTopics.map((topic) => {
            const count = byTopic[topic.key] || 0;
            return (
              <div key={topic.key} className="fm-col-4">
                <Card style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        background: 'var(--bg-muted)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Icon name={topic.icon} size={18} />
                    </span>
                    <Badge variant="neutral">
                      {page ? `${fmtCount(count)} ${count === 1 ? 'Guide' : 'Guides'}` : '…'}
                    </Badge>
                  </div>
                  <div style={{ flex: 1 }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                      {topic.label}
                    </h3>
                    <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      {topic.desc}
                    </p>
                  </div>
                  <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                    <Button variant="ghost" onClick={() => setSelectedTopic(topic)}>
                      Open Topic
                    </Button>
                  </div>
                </Card>
              </div>
            );
          })}
        </div>

        {/* Recently Updated Guides (or search results) */}
        {loading && !page ? (
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </div>
          </Card>
        ) : error ? (
          <Banner
            action={
              <Button variant="sm" onClick={reload}>
                Retry
              </Button>
            }
          >
            {error}
          </Banner>
        ) : (
          <Card>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="manual" size={16} />
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {searchQuery ? 'Matching Guides' : 'Recently Updated Operational Manuals'}
                </h2>
              </div>
              <Badge variant="neutral">{fmtCount(articles.length)}</Badge>
            </div>

            {articles.length === 0 ? (
              <EmptyState
                icon="manual"
                title={searchQuery ? 'No guides match this search' : 'No guides yet'}
                description={
                  searchQuery
                    ? 'Search matches article titles and summaries.'
                    : 'Articles and internal runbooks appear here once a manager publishes them.'
                }
                actionLabel={searchQuery ? 'Clear search' : undefined}
                onAction={searchQuery ? () => setSearchInput('') : undefined}
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {articles.map((guide) => (
                  <ArticleRow key={guide.id} guide={guide} onOpen={() => setArticleId(guide.id)} />
                ))}
              </div>
            )}
          </Card>
        )}

        {/* Topic Detail Drawer */}
        <Drawer
          open={Boolean(selectedTopic && !articleId)}
          onOpenChange={(open) => {
            if (!open) setSelectedTopic(null);
          }}
          title={selectedTopic ? `Manual: ${selectedTopic.label}` : 'Manual'}
          description={selectedTopic?.desc}
          footer={
            <Button variant="light" onClick={() => setSelectedTopic(null)}>
              Close Runbook
            </Button>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
            {topicError ? (
              <Banner
                action={
                  <Button variant="sm" onClick={reload}>
                    Retry
                  </Button>
                }
              >
                {topicError}
              </Banner>
            ) : !topicPage ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SkeletonRow />
                <SkeletonRow />
              </div>
            ) : topicPage.items.length === 0 ? (
              <EmptyState
                icon="manual"
                title="No guides in this topic yet"
                description="Published guides for this topic will appear here."
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {topicPage.items.map((guide) => (
                  <ArticleRow key={guide.id} guide={guide} onOpen={() => setArticleId(guide.id)} />
                ))}
                {topicPage.total > topicPage.items.length && (
                  <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--text-muted)' }}>
                    Showing the {fmtCount(topicPage.items.length)} most recently updated of{' '}
                    {fmtCount(topicPage.total)}.
                  </p>
                )}
              </div>
            )}
          </div>
        </Drawer>

        {/* Article Detail Drawer */}
        <Drawer
          open={Boolean(articleId && !editorMode)}
          onOpenChange={(open) => {
            if (!open) setArticleId(null);
          }}
          title={article ? article.title : 'Guide'}
          footer={
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', width: '100%' }}>
              <Button variant="light" onClick={() => setArticleId(null)}>
                {selectedTopic ? 'Back to topic' : 'Close'}
              </Button>
              {canManage && article && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <Button variant="light" onClick={() => openEdit(article)}>
                    Edit
                  </Button>
                  {article.status !== 'published' && (
                    <Button variant="primary" onClick={() => setStatusAction('published')}>
                      Publish
                    </Button>
                  )}
                  {article.status !== 'archived' ? (
                    <Button variant="light" onClick={() => setStatusAction('archived')}>
                      Archive
                    </Button>
                  ) : (
                    <Button variant="light" onClick={() => setStatusAction('draft')}>
                      Restore to Draft
                    </Button>
                  )}
                </div>
              )}
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 13 }}>
            {articleError ? (
              <Banner
                action={
                  <Button variant="sm" onClick={() => setArticleId(articleId)}>
                    Retry
                  </Button>
                }
              >
                {articleError}
              </Banner>
            ) : !article ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SkeletonRow />
                <SkeletonRow />
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <Badge variant={article.status === 'published' ? 'soft' : 'warn'}>
                    {article.status}
                  </Badge>
                  <Badge variant="neutral">{audienceText(article.audience)}</Badge>
                  {article.topic && <Badge variant="neutral">{article.topic}</Badge>}
                </div>
                {article.summary && (
                  <p style={{ margin: 0, color: 'var(--text-muted)', lineHeight: 1.5 }}>{article.summary}</p>
                )}
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    background: 'var(--bg-muted)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                    whiteSpace: 'pre-wrap',
                    lineHeight: 1.6,
                    fontSize: 13,
                  }}
                >
                  {article.body || 'No body yet.'}
                </div>
                <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)' }}>
                  Updated {fmtDateTime(article.updated_at)}
                  {article.updated_by?.display_name ? ` by ${article.updated_by.display_name}` : ''}
                </p>
              </>
            )}
          </div>
        </Drawer>
        {/* Create / Edit Article Drawer */}
        <Drawer
          open={Boolean(editorMode)}
          onOpenChange={(open) => {
            if (!open && !saving) setEditorMode(null);
          }}
          title={editorMode?.mode === 'edit' ? `Edit: ${editorMode.article.title}` : 'New Help Article'}
          description="Published articles with a non-admin audience appear on the public /help center."
          footer={
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', width: '100%' }}>
              <Button variant="light" disabled={saving} onClick={() => setEditorMode(null)}>
                Cancel
              </Button>
              <Button variant="primary" loading={saving} type="submit" form="admin-help-article-form">
                {saving ? 'Saving…' : editorMode?.mode === 'edit' ? 'Save Changes' : 'Create Article'}
              </Button>
            </div>
          }
        >
          <form
            id="admin-help-article-form"
            onSubmit={submitEditor}
            style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}
          >
            <div>
              <label htmlFor="help-ed-title" style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>
                Title
              </label>
              <input
                id="help-ed-title"
                type="text"
                maxLength={200}
                value={formTitle}
                onChange={(e) => {
                  const val = e.target.value;
                  setFormTitle(val);
                  if (!slugTouched && editorMode?.mode === 'create') {
                    setFormSlug(slugifyTitle(val));
                  }
                }}
                style={{
                  width: '100%',
                  height: 38,
                  padding: '0 10px',
                  borderRadius: 'var(--fm-r-sm)',
                  border: '1px solid var(--fm-border)',
                  background: 'var(--fm-surface)',
                }}
              />
              {formErrors.title && (
                <span role="alert" style={{ fontSize: 12, color: '#B42318' }}>{formErrors.title}</span>
              )}
            </div>

            <div>
              <label htmlFor="help-ed-slug" style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>
                Slug
              </label>
              <input
                id="help-ed-slug"
                type="text"
                maxLength={120}
                value={formSlug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setFormSlug(e.target.value.toLowerCase());
                }}
                placeholder="e.g. startup-workspace-setup"
                style={{
                  width: '100%',
                  height: 38,
                  padding: '0 10px',
                  borderRadius: 'var(--fm-r-sm)',
                  border: '1px solid var(--fm-border)',
                  background: 'var(--fm-surface)',
                  fontFamily: 'monospace',
                  fontSize: 12,
                }}
              />
              {formErrors.slug && (
                <span role="alert" style={{ fontSize: 12, color: '#B42318' }}>{formErrors.slug}</span>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label htmlFor="help-ed-audience" style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>
                  Audience
                </label>
                <select
                  id="help-ed-audience"
                  value={formAudience}
                  onChange={(e) => setFormAudience(e.target.value as '' | ArticleAudience)}
                  style={{
                    width: '100%',
                    height: 38,
                    padding: '0 10px',
                    borderRadius: 'var(--fm-r-sm)',
                    border: '1px solid var(--fm-border)',
                    background: 'var(--fm-surface)',
                  }}
                >
                  {AUDIENCE_OPTIONS.map((opt) => (
                    <option key={opt.value || 'all'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {formErrors.audience && (
                  <span role="alert" style={{ fontSize: 12, color: '#B42318' }}>{formErrors.audience}</span>
                )}
              </div>

              <div>
                <label htmlFor="help-ed-topic" style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>
                  Topic (optional)
                </label>
                <input
                  id="help-ed-topic"
                  type="text"
                  maxLength={40}
                  list="help-topic-suggestions"
                  value={formTopic}
                  onChange={(e) => setFormTopic(e.target.value.toLowerCase())}
                  placeholder="e.g. getting-started"
                  style={{
                    width: '100%',
                    height: 38,
                    padding: '0 10px',
                    borderRadius: 'var(--fm-r-sm)',
                    border: '1px solid var(--fm-border)',
                    background: 'var(--fm-surface)',
                  }}
                />
                <datalist id="help-topic-suggestions">
                  {HELP_TOPICS.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                  <option value="getting-started" />
                  <option value="data-room" />
                  <option value="mentorship" />
                  <option value="investing" />
                  <option value="hiring" />
                </datalist>
                {formErrors.topic && (
                  <span role="alert" style={{ fontSize: 12, color: '#B42318' }}>{formErrors.topic}</span>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="help-ed-status" style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>
                Status
              </label>
              <select
                id="help-ed-status"
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as 'draft' | 'published' | 'archived')}
                style={{
                  width: '100%',
                  height: 38,
                  padding: '0 10px',
                  borderRadius: 'var(--fm-r-sm)',
                  border: '1px solid var(--fm-border)',
                  background: 'var(--fm-surface)',
                }}
              >
                <option value="draft">Draft (hidden from /help)</option>
                <option value="published">Published (live)</option>
                {editorMode?.mode === 'edit' && <option value="archived">Archived</option>}
              </select>
              {formErrors.status && (
                <span role="alert" style={{ fontSize: 12, color: '#B42318' }}>{formErrors.status}</span>
              )}
            </div>

            <div>
              <label htmlFor="help-ed-summary" style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>
                Summary (card excerpt, optional)
              </label>
              <textarea
                id="help-ed-summary"
                rows={2}
                maxLength={300}
                value={formSummary}
                onChange={(e) => setFormSummary(e.target.value)}
                style={{
                  width: '100%',
                  padding: 10,
                  borderRadius: 'var(--fm-r-sm)',
                  border: '1px solid var(--fm-border)',
                  background: 'var(--fm-surface)',
                }}
              />
              {formErrors.summary && (
                <span role="alert" style={{ fontSize: 12, color: '#B42318' }}>{formErrors.summary}</span>
              )}
            </div>

            <div>
              <label htmlFor="help-ed-body" style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>
                Body (plain text / Markdown)
              </label>
              <textarea
                id="help-ed-body"
                rows={7}
                maxLength={50000}
                value={formBody}
                onChange={(e) => setFormBody(e.target.value)}
                style={{
                  width: '100%',
                  padding: 10,
                  borderRadius: 'var(--fm-r-sm)',
                  border: '1px solid var(--fm-border)',
                  background: 'var(--fm-surface)',
                  resize: 'vertical',
                }}
              />
              {formErrors.body && (
                <span role="alert" style={{ fontSize: 12, color: '#B42318' }}>{formErrors.body}</span>
              )}
            </div>

            <div>
              <label htmlFor="help-ed-reason" style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}>
                Audit Reason
              </label>
              <input
                id="help-ed-reason"
                type="text"
                maxLength={500}
                value={formReason}
                onChange={(e) => setFormReason(e.target.value)}
                placeholder="Why are you creating or updating this article?"
                style={{
                  width: '100%',
                  height: 38,
                  padding: '0 10px',
                  borderRadius: 'var(--fm-r-sm)',
                  border: '1px solid var(--fm-border)',
                  background: 'var(--fm-surface)',
                }}
              />
              {formErrors.reason && (
                <span role="alert" style={{ fontSize: 12, color: '#B42318' }}>{formErrors.reason}</span>
              )}
            </div>

            {formError && (
              <Banner>
                <strong>Error:</strong> {formError}
              </Banner>
            )}
          </form>
        </Drawer>

        {/* Quick Status Change Reason Drawer */}
        {statusAction && article && (
          <ReasonDrawer
            open={Boolean(statusAction)}
            title={
              statusAction === 'published'
                ? `Publish "${article.title}"`
                : statusAction === 'archived'
                  ? `Archive "${article.title}"`
                  : `Move "${article.title}" to Draft`
            }
            description={
              statusAction === 'published'
                ? 'This article will become visible immediately on /help (unless audience is admin).'
                : 'This article will no longer appear on the public /help center.'
            }
            confirmLabel={
              statusAction === 'published'
                ? 'Publish'
                : statusAction === 'archived'
                  ? 'Archive'
                  : 'Move to Draft'
            }
            messageLabel="Audit Reason"
            messagePlaceholder="Record why you are changing this article's status…"
            messageRequired
            onSubmit={submitStatusChange}
            onClose={() => setStatusAction(null)}
          />
        )}
      </div>
    </AppShell>
  );
}

function ArticleRow({ guide, onOpen }: { guide: HelpArticleSummary; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      style={{
        width: '100%',
        textAlign: 'left',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '10px 12px',
        borderRadius: 12,
        background: 'var(--bg-muted)',
        border: '1px solid var(--border-subtle)',
        cursor: 'pointer',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{guide.title}</span>
        {guide.internal && <Badge variant="warn">Internal</Badge>}
        {guide.status !== 'published' && <Badge variant="neutral">{guide.status}</Badge>}
        {guide.updated_by?.display_name && (
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            by {guide.updated_by.display_name}
          </span>
        )}
      </div>
      <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
        {fmtDateTime(guide.updated_at)}
      </span>
    </button>
  );
}

export default function AdminHelpPage() {
  return (
    <AdminRoleGuard adminLevel="analyst">
      <ToastProvider>
        <Suspense fallback={<AdminHelpSkeletonContent />}>
          <HelpLibrary />
        </Suspense>
      </ToastProvider>
    </AdminRoleGuard>
  );
}
