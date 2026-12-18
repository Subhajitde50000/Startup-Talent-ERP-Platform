'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import type { FormaRole } from '@/components/ui/AppShell';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  FilterChips,
  Icon,
  PageHeader,
  SkeletonCard,
} from '@/components/ui/index';
import { HelpCenterSkeletonContent } from './loading';

interface HelpArticleSummary {
  id: string;
  slug: string;
  title: string;
  topic?: string | null;
  summary?: string | null;
}

interface HelpArticleDetail extends HelpArticleSummary {
  body?: string | null;
}

interface HelpListResponse {
  items: HelpArticleSummary[];
}

const ROLE_LABELS: Record<string, string> = {
  startup: 'Startup',
  mentor: 'Mentor',
  investor: 'Investor',
  employer: 'Employer',
  jobseeker: 'Job seeker',
};

const SHELL_ROLES = new Set<FormaRole>([
  'startup',
  'mentor',
  'investor',
  'employer',
  'jobseeker',
]);

function HelpShell({
  role,
  loading,
  hasUser,
  children,
}: {
  role?: string | null;
  loading: boolean;
  hasUser: boolean;
  children: React.ReactNode;
}) {
  if (!loading && hasUser && role && SHELL_ROLES.has(role as FormaRole)) {
    return <AppShell role={role as FormaRole}>{children}</AppShell>;
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-canvas, #FAF8F4)',
        color: 'var(--text-primary, #0F1B2D)',
      }}
    >
      {!loading && !hasUser && (
        <header
          style={{
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-surface)',
            padding: '14px 20px',
          }}
        >
          <div
            style={{
              maxWidth: 1040,
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            <Link
              href="/help"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 17,
                fontWeight: 700,
                color: 'var(--text-primary)',
                textDecoration: 'none',
              }}
            >
              <Icon name="help" size={18} />
              <span>Forma Help Center</span>
            </Link>
            <Link href="/login?next=%2Fhelp">
              <Button variant="light">Sign in</Button>
            </Link>
          </div>
        </header>
      )}
      <main style={{ maxWidth: 1040, margin: '0 auto', padding: '28px 16px 48px' }}>{children}</main>
    </div>
  );
}

function HelpArticlesContent() {
  const { user, loading: authLoading } = useAuth() as unknown as {
    user: { primary_role?: string } | null;
    loading: boolean;
  };
  const userRole = user?.primary_role || null;

  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [selectedTopic, setSelectedTopic] = useState('');
  const [allRoles, setAllRoles] = useState(false);
  const [result, setResult] = useState<HelpListResponse | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const [article, setArticle] = useState<HelpArticleDetail | null>(null);
  const [articleError, setArticleError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQuery(queryInput.trim()), 300);
    return () => clearTimeout(t);
  }, [queryInput]);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    const audience = (!allRoles && userRole ? userRole : undefined) as FormaRole | undefined;
    api.help
      .list(
        {
          q: query || undefined,
          topic: selectedTopic || undefined,
          audience,
          limit: 50,
        },
        controller.signal
      )
      .then((res) => setResult(res as HelpListResponse))
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Could not load the help articles.');
        }
      });
    return () => controller.abort();
  }, [allRoles, query, reloadKey, selectedTopic, userRole]);

  useEffect(() => {
    if (!openSlug) return undefined;
    const controller = new AbortController();
    setArticle(null);
    setArticleError('');
    api.help
      .get(openSlug, controller.signal)
      .then((res) => setArticle(res as HelpArticleDetail))
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setArticleError(err instanceof Error ? err.message : 'Could not load this article.');
        }
      });
    return () => controller.abort();
  }, [openSlug]);

  const items = useMemo(() => result?.items || [], [result]);
  const topics = useMemo(() => {
    const set = new Set<string>();
    for (const art of items) {
      if (art.topic) set.add(art.topic);
    }
    if (selectedTopic) set.add(selectedTopic);
    return Array.from(set).sort();
  }, [items, selectedTopic]);

  const raiseHref = user ? '/help/tickets/new' : '/login?next=%2Fhelp%2Ftickets%2Fnew';
  const myTicketsHref = user ? '/help/tickets' : '/login?next=%2Fhelp%2Ftickets';

  return (
    <HelpShell role={userRole} loading={authLoading} hasUser={Boolean(user)}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Home', href: '/' },
            { label: 'Help Center' },
          ]}
          title="Help & Support Center"
          subtitle={
            userRole && ROLE_LABELS[userRole]
              ? `Guides, FAQs, and support for ${ROLE_LABELS[userRole]} accounts.`
              : 'Frequently asked questions, platform guides, and support tickets.'
          }
          actions={
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Link href={myTicketsHref}>
                <Button variant="light">My tickets</Button>
              </Link>
              <Link href={raiseHref}>
                <Button variant="primary">
                  <Icon name="add" size={14} />
                  <span>Raise a ticket</span>
                </Button>
              </Link>
            </div>
          }
        />

        {/* Search & Filter Controls */}
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
                <label htmlFor="help-article-search" className="fm-sr-only">
                  Search help articles
                </label>
                <input
                  id="help-article-search"
                  type="search"
                  className="fm-input"
                  placeholder="Search FAQs and help articles…"
                  value={queryInput}
                  maxLength={100}
                  onChange={(e) => setQueryInput(e.target.value)}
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

              {userRole && (
                <Button
                  variant={allRoles ? 'dark' : 'light'}
                  aria-pressed={allRoles}
                  onClick={() => setAllRoles((prev) => !prev)}
                >
                  {allRoles ? 'Showing all roles' : `${ROLE_LABELS[userRole] || userRole} + general`}
                </Button>
              )}
            </div>

            {topics.length > 0 && (
              <FilterChips
                options={[
                  { value: '', label: 'All topics' },
                  ...topics.map((t) => ({ value: t, label: t.replace(/_/g, ' ') })),
                ]}
                value={selectedTopic}
                onChange={setSelectedTopic}
                ariaLabel="Filter by topic"
              />
            )}
          </div>
        </Card>

        {/* Articles Content */}
        {error ? (
          <Banner
            action={
              <Button variant="sm" onClick={() => setReloadKey((k) => k + 1)}>
                Retry
              </Button>
            }
          >
            {error}
          </Banner>
        ) : !result ? (
          <div className="fm-row">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="fm-col-6">
                <SkeletonCard lines={3} />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <Card>
            <EmptyState
              icon="help"
              title={query ? 'No articles match your search' : 'No help articles yet'}
              description={
                query
                  ? 'Try other words, toggle all roles, or raise a support ticket and we will help.'
                  : 'Raise a support ticket and our team will help.'
              }
              actionLabel={query ? 'Clear search' : 'Raise a ticket'}
              onAction={query ? () => setQueryInput('') : undefined}
              actionHref={query ? undefined : raiseHref}
            />
          </Card>
        ) : (
          <div className="fm-row">
            {items.map((art) => {
              const open = openSlug === art.slug;
              return (
                <div key={art.id} className={open ? 'fm-col-12' : 'fm-col-6'}>
                  <Card style={{ height: '100%' }}>
                    <button
                      type="button"
                      onClick={() => setOpenSlug(open ? null : art.slug)}
                      aria-expanded={open}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        background: 'none',
                        border: 0,
                        padding: 0,
                        cursor: 'pointer',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                        }}
                      >
                        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {art.title}
                        </h2>
                        {art.topic && <Badge variant="neutral">{art.topic.replace(/_/g, ' ')}</Badge>}
                      </div>
                      {art.summary && (
                        <p
                          style={{
                            margin: '8px 0 0',
                            fontSize: 12,
                            color: 'var(--text-muted)',
                            lineHeight: 1.55,
                          }}
                        >
                          {art.summary}
                        </p>
                      )}
                    </button>

                    {open && (
                      <div
                        style={{
                          marginTop: 12,
                          paddingTop: 12,
                          borderTop: '1px solid var(--border-subtle)',
                        }}
                      >
                        {articleError ? (
                          <Banner>{articleError}</Banner>
                        ) : !article ? (
                          <p role="status" style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                            Loading…
                          </p>
                        ) : (
                          <p
                            style={{
                              margin: 0,
                              fontSize: 13,
                              color: 'var(--text-primary)',
                              lineHeight: 1.6,
                              whiteSpace: 'pre-wrap',
                            }}
                          >
                            {article.body}
                          </p>
                        )}
                      </div>
                    )}
                  </Card>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </HelpShell>
  );
}

export default function HelpPageRoute() {
  return (
    <Suspense fallback={<HelpCenterSkeletonContent />}>
      <HelpArticlesContent />
    </Suspense>
  );
}
