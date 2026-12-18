'use client';

/**
 * Role-aware Help Center and Support Tickets for signed-in users & visitors.
 *
 * - /help: role-aware published help articles (/help/articles) with topic pills,
 *   debounced search, "All roles" toggle, and CTAs to /help/tickets/new & /help/tickets.
 * - /help/tickets: user's own tickets with status tabs & pagination.
 * - /help/tickets/new: create ticket form with optional org context & attachments.
 * - /help/tickets/[ticketId]: thread with attachments, reply uploader, and 15s
 *   visibility-aware polling (since/304).
 */
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Search, ArrowLeft, ChevronRight, MessageCircle, Plus, LifeBuoy } from 'lucide-react';
import {
  StartupShell,
  MentorShell,
  InvestorShell,
  EmployerShell,
  JobSeekerShell,
} from './index';
import { JobBtn } from './jobseeker-ui';
import { EmptyBlock, ErrorBlock, FieldError, LoadingBlock, fieldErrorsFrom } from './async-state';
import { SupportAttachmentChips, SupportAttachmentUploader } from './support-attachments';
import { useAuth } from '@/lib/auth-context';
import { api, ApiError } from '@/lib/api/client';

const STATUS_TEXT = {
  new: 'Received',
  open: 'In progress',
  pending: 'Waiting for you',
  on_hold: 'On hold',
  escalated: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
};
const STATUS_CLASS = {
  pending: 'bg-[#FDF3E0] text-[#9A6210]',
  resolved: 'bg-[#E7F3EC] text-[#286749]',
  closed: 'bg-slate-100 text-slate-600',
};

const PUBLIC_AUDIENCE_ROLES = new Set(['startup', 'mentor', 'investor', 'employer', 'jobseeker']);

const ROLE_LABELS = {
  startup: 'Startup',
  mentor: 'Mentor',
  investor: 'Investor',
  employer: 'Employer',
  jobseeker: 'Job seeker',
};

const TICKET_TABS = [
  { key: 'all', label: 'All', query: {} },
  { key: 'open', label: 'Open', query: { open_only: true } },
  { key: 'pending', label: 'Waiting for you', query: { status: 'pending' } },
  { key: 'resolved', label: 'Resolved', query: { status: 'resolved' } },
  { key: 'closed', label: 'Closed', query: { status: 'closed' } },
];

const fmtDateTime = (value) =>
  value
    ? new Date(value).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '—';

function StatusPill({ status }) {
  return (
    <span
      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
        STATUS_CLASS[status] || 'bg-[#F3EBDD] text-[#0F1B2D]'
      }`}
    >
      {STATUS_TEXT[status] || status}
    </span>
  );
}

function RoleAwareShell({ page, children }) {
  const { user, loading } = useAuth();
  const role = user?.primary_role;

  if (!loading && !user) {
    return (
      <div className="min-h-screen bg-[#FAF8F4] text-[#0F1B2D]">
        <header className="border-b border-[#E5E1D8] bg-white px-4 py-4 sm:px-7">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
            <Link href="/help" className="inline-flex items-center gap-2 font-serif text-lg font-bold text-[#0F1B2D]">
              <LifeBuoy size={18} className="text-[#B8955A]" />
              Forma Help Center
            </Link>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <Link href="/login?next=%2Fhelp" className="rounded-lg border border-[#E5E1D8] px-3 py-1.5 hover:bg-[#FAF8F4]">
                Sign in
              </Link>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-6 sm:px-7">{children}</main>
      </div>
    );
  }

  if (role === 'startup') {
    return <StartupShell active="Help" module="Help" page={page}>{children}</StartupShell>;
  }
  if (role === 'mentor') {
    return <MentorShell active="Help" module="Help" page={page}>{children}</MentorShell>;
  }
  if (role === 'investor') {
    return <InvestorShell active="Help" module="Help" page={page}>{children}</InvestorShell>;
  }
  if (role === 'employer') {
    return <EmployerShell active="Help" module="Help" page={page}>{children}</EmployerShell>;
  }
  if (role === 'jobseeker') {
    return <JobSeekerShell active="Help" module="Help" page={page}>{children}</JobSeekerShell>;
  }

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#0F1B2D]">
      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-7">{children}</main>
    </div>
  );
}

export function HelpPage({ page = 'help', view = 'articles', ticketId }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading: authLoading } = useAuth();
  const isProtectedView = view !== 'articles';

  useEffect(() => {
    if (!authLoading && !user && isProtectedView) {
      const target = pathname || '/help/tickets';
      router.replace(`/login?next=${encodeURIComponent(target)}`);
    }
  }, [authLoading, isProtectedView, pathname, router, user]);

  const raiseHref = user ? '/help/tickets/new' : '/login?next=%2Fhelp%2Ftickets%2Fnew';
  const myTicketsHref = user ? '/help/tickets' : '/login?next=%2Fhelp%2Ftickets';

  return (
    <RoleAwareShell page={page}>
      <div className="space-y-6 max-w-4xl pb-10">
        <header className="rounded-2xl border border-[#E5E1D8] bg-white p-5 sm:p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl md:text-2xl font-serif font-bold text-[#0F1B2D]">
              Help &amp; Support Center
            </h1>
            <p className="text-xs text-[#6B7280] mt-1">
              {user?.primary_role && ROLE_LABELS[user.primary_role]
                ? `Guides, FAQs, and support for ${ROLE_LABELS[user.primary_role]} accounts.`
                : 'Frequently asked questions, platform guides, and support tickets.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {view !== 'articles' && (
              <Link
                href="/help"
                className="text-xs font-semibold text-[#0F1B2D] underline-offset-2 hover:underline"
              >
                Help articles
              </Link>
            )}
            {view !== 'tickets' && (
              <Link
                href={myTicketsHref}
                className="text-xs font-semibold text-[#0F1B2D] underline-offset-2 hover:underline"
              >
                My tickets
              </Link>
            )}
            {view !== 'new' && (
              <Link
                href={raiseHref}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1B2D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1C2B42]"
              >
                <Plus size={14} />
                Raise a ticket
              </Link>
            )}
          </div>
        </header>

        {isProtectedView && (authLoading || !user) ? (
          <LoadingBlock label="Checking your session" />
        ) : (
          <>
            {view === 'articles' && (
              <Articles
                userRole={
                  user?.primary_role && PUBLIC_AUDIENCE_ROLES.has(user.primary_role)
                    ? user.primary_role
                    : null
                }
                authLoading={authLoading}
              />
            )}
            {view === 'tickets' && <MyTickets />}
            {view === 'new' && <NewTicketPage userRole={user?.primary_role || null} />}
            {view === 'ticket' && <TicketThread ticketId={ticketId} />}
          </>
        )}
      </div>
    </RoleAwareShell>
  );
}

function Articles({ userRole, authLoading }) {
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [selectedTopic, setSelectedTopic] = useState('');
  const [allRoles, setAllRoles] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [openSlug, setOpenSlug] = useState(null);
  const [article, setArticle] = useState(null);
  const [articleError, setArticleError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQuery(queryInput.trim()), 300);
    return () => clearTimeout(t);
  }, [queryInput]);

  useEffect(() => {
    if (authLoading) return undefined;
    const controller = new AbortController();
    setError('');
    const audience = !allRoles && userRole ? userRole : undefined;
    api.help
      .list(
        {
          q: query || undefined,
          topic: selectedTopic || undefined,
          audience,
          limit: 50,
        },
        controller.signal,
      )
      .then(setResult)
      .catch((err) => {
        if (err?.name !== 'AbortError') setError(err?.message || 'Could not load the help articles.');
      });
    return () => controller.abort();
  }, [allRoles, authLoading, query, reloadKey, selectedTopic, userRole]);

  useEffect(() => {
    if (!openSlug) return undefined;
    const controller = new AbortController();
    setArticle(null);
    setArticleError('');
    api.help
      .get(openSlug, controller.signal)
      .then(setArticle)
      .catch((err) => {
        if (err?.name !== 'AbortError') setArticleError(err?.message || 'Could not load this article.');
      });
    return () => controller.abort();
  }, [openSlug]);

  const items = useMemo(() => result?.items || [], [result]);
  const topics = useMemo(() => {
    const set = new Set();
    for (const art of items) {
      if (art.topic) set.add(art.topic);
    }
    if (selectedTopic) set.add(selectedTopic);
    return Array.from(set).sort();
  }, [items, selectedTopic]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A0A7B4]" size={16} />
          <label htmlFor="help-article-search" className="sr-only">
            Search help articles
          </label>
          <input
            id="help-article-search"
            type="text"
            placeholder="Search FAQs and help articles..."
            value={queryInput}
            maxLength={100}
            onChange={(e) => setQueryInput(e.target.value)}
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#E5E1D8] bg-white text-xs text-[#0F1B2D] focus:border-[#B8955A] focus:outline-none"
          />
        </div>

        {userRole && (
          <button
            type="button"
            aria-pressed={allRoles}
            onClick={() => setAllRoles((prev) => !prev)}
            className={`h-11 shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
              allRoles
                ? 'border-[#0F1B2D] bg-[#0F1B2D] text-white'
                : 'border-[#E5E1D8] bg-white text-[#0F1B2D] hover:bg-[#FAF8F4]'
            }`}
          >
            {allRoles ? 'Showing all roles' : `${ROLE_LABELS[userRole] || userRole} + general`}
          </button>
        )}
      </div>

      {topics.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by topic">
          <button
            type="button"
            onClick={() => setSelectedTopic('')}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
              selectedTopic === ''
                ? 'bg-[#0F1B2D] text-white'
                : 'border border-[#E5E1D8] bg-white text-[#4A5568] hover:bg-[#FAF8F4]'
            }`}
          >
            All topics
          </button>
          {topics.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSelectedTopic(t === selectedTopic ? '' : t)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold capitalize transition-colors ${
                selectedTopic === t
                  ? 'bg-[#0F1B2D] text-white'
                  : 'border border-[#E5E1D8] bg-white text-[#4A5568] hover:bg-[#FAF8F4]'
              }`}
            >
              {t.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
      )}

      {error ? (
        <ErrorBlock
          title="Could not load the help articles"
          message={error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : !result ? (
        <LoadingBlock label="Loading help articles" />
      ) : items.length === 0 ? (
        <EmptyBlock
          title={query ? 'No articles match your search' : 'No help articles yet'}
          hint={
            query
              ? 'Try other words, toggle all roles, or raise a support ticket and we will help.'
              : 'Raise a support ticket and our team will help.'
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {items.map((art) => {
            const open = openSlug === art.slug;
            return (
              <div
                key={art.id}
                className={`p-4 rounded-xl border border-[#E5E1D8] bg-white space-y-1.5 shadow-sm ${
                  open ? 'sm:col-span-2' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => setOpenSlug(open ? null : art.slug)}
                  aria-expanded={open}
                  className="w-full text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-bold text-[#0F1B2D]">{art.title}</h2>
                    {art.topic && (
                      <span className="shrink-0 rounded bg-[#FAF8F4] px-2 py-0.5 text-[10px] font-medium text-[#6B7280] capitalize">
                        {art.topic.replace(/_/g, ' ')}
                      </span>
                    )}
                  </div>
                  {art.summary && (
                    <p className="text-xs text-[#6B7280] leading-relaxed mt-1.5">{art.summary}</p>
                  )}
                </button>
                {open && (
                  <div className="pt-2 border-t border-[#E5E1D8] mt-2">
                    {articleError ? (
                      <p role="alert" className="text-xs text-[#B42318]">
                        {articleError}
                      </p>
                    ) : !article ? (
                      <p role="status" className="text-xs text-[#6B7280]">
                        Loading…
                      </p>
                    ) : (
                      <p className="text-xs text-[#0F1B2D] leading-relaxed whitespace-pre-wrap">
                        {article.body}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function NewTicketPage({ userRole }) {
  const router = useRouter();
  const [categories, setCategories] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const [subject, setSubject] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.support
      .categories(controller.signal)
      .then((res) => {
        const sorted = [...res.items].sort((a, b) => {
          const aMatch = userRole && a.key.includes(userRole) ? 0 : 1;
          const bMatch = userRole && b.key.includes(userRole) ? 0 : 1;
          return aMatch - bMatch || a.label.localeCompare(b.label);
        });
        setCategories(sorted);
      })
      .catch(() => {});

    api.organizations
      .mine(controller.signal)
      .then((list) => setOrgs(Array.isArray(list) ? list : []))
      .catch(() => setOrgs([]));

    return () => controller.abort();
  }, [userRole]);

  const uploadingCount = attachments.filter((a) => a.status === 'uploading').length;
  const attachmentErrors = attachments.some((a) => a.status === 'error');
  const readyFileIds = attachments
    .filter((a) => a.status === 'ready' && a.fileId)
    .map((a) => a.fileId);

  const submit = async (e) => {
    e.preventDefault();
    if (saving || uploadingCount > 0 || attachmentErrors) return;

    const nextErrors = {};
    if (subject.trim().length < 3) nextErrors.subject = 'Subject must be at least 3 characters.';
    if (!body.trim()) nextErrors.body = 'Please describe your question or issue.';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    setErrors({});
    setFormError('');
    try {
      const ticket = await api.support.create({
        subject: subject.trim(),
        body: body.trim(),
        category_id: categoryId || null,
        organization_id: organizationId || null,
        attachment_file_ids: readyFileIds,
      });
      router.push(`/help/tickets/${ticket.id}`);
    } catch (err) {
      const fields = fieldErrorsFrom(err);
      setErrors(fields);
      if (!['subject', 'body', 'category_id', 'organization_id', 'attachment_file_ids'].some((k) => fields[k])) {
        setFormError(err?.message || 'The ticket could not be sent.');
      }
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <Link
        href="/help/tickets"
        className="inline-flex items-center gap-1 text-xs text-[#6B7280] hover:text-[#0F1B2D]"
      >
        <ArrowLeft size={13} /> My tickets
      </Link>

      <form
        onSubmit={submit}
        className="rounded-2xl border border-[#E5E1D8] bg-white p-5 sm:p-6 shadow-sm space-y-4"
      >
        <div>
          <h2 className="text-base font-serif font-bold text-[#0F1B2D]">Raise a support ticket</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Share details and optional screenshots or documents so our support team can help quickly.
          </p>
        </div>

        <div>
          <label htmlFor="ticket-subject" className="block text-[11px] font-semibold text-[#4A5568] mb-1">
            Subject
          </label>
          <input
            id="ticket-subject"
            type="text"
            value={subject}
            maxLength={200}
            onChange={(e) => setSubject(e.target.value)}
            aria-invalid={Boolean(errors.subject)}
            placeholder="A short summary of your issue"
            className="w-full h-10 px-3 rounded-lg border border-[#E5E1D8] bg-white text-xs text-[#0F1B2D] focus:border-[#B8955A] focus:outline-none"
          />
          <FieldError>{errors.subject}</FieldError>
        </div>

        <div className={`grid gap-4 ${orgs.length > 0 ? 'sm:grid-cols-2' : ''}`}>
          <div>
            <label htmlFor="ticket-category" className="block text-[11px] font-semibold text-[#4A5568] mb-1">
              Category
            </label>
            <select
              id="ticket-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              aria-invalid={Boolean(errors.category_id)}
              className="w-full h-10 px-3 rounded-lg border border-[#E5E1D8] bg-white text-xs text-[#0F1B2D] focus:border-[#B8955A] focus:outline-none"
            >
              <option value="">Not sure</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <FieldError>{errors.category_id}</FieldError>
          </div>

          {orgs.length > 0 && (
            <div>
              <label htmlFor="ticket-org" className="block text-[11px] font-semibold text-[#4A5568] mb-1">
                Organization (optional)
              </label>
              <select
                id="ticket-org"
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                aria-invalid={Boolean(errors.organization_id)}
                className="w-full h-10 px-3 rounded-lg border border-[#E5E1D8] bg-white text-xs text-[#0F1B2D] focus:border-[#B8955A] focus:outline-none"
              >
                <option value="">Personal account</option>
                {orgs.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
              <FieldError>{errors.organization_id}</FieldError>
            </div>
          )}
        </div>

        <div>
          <label htmlFor="ticket-body" className="block text-[11px] font-semibold text-[#4A5568] mb-1">
            Details
          </label>
          <textarea
            id="ticket-body"
            rows={5}
            value={body}
            maxLength={5000}
            onChange={(e) => setBody(e.target.value)}
            aria-invalid={Boolean(errors.body)}
            placeholder="Describe what happened, what you expected, and any relevant IDs or steps..."
            className="w-full p-3 rounded-lg border border-[#E5E1D8] bg-white text-xs text-[#0F1B2D] focus:border-[#B8955A] focus:outline-none"
          />
          <FieldError>{errors.body}</FieldError>
        </div>

        <SupportAttachmentUploader
          items={attachments}
          onChange={setAttachments}
          disabled={saving}
        />
        <FieldError>{errors.attachment_file_ids}</FieldError>

        {formError && (
          <p role="alert" className="text-xs text-[#B42318]">
            {formError}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#E5E1D8]">
          <Link
            href="/help/tickets"
            className="inline-flex items-center rounded-lg border border-[#E5E1D8] px-3.5 py-2 text-xs font-semibold text-[#0F1B2D] hover:bg-[#FAF8F4]"
          >
            Cancel
          </Link>
          <JobBtn
            primary
            small
            type="submit"
            disabled={saving || uploadingCount > 0 || attachmentErrors}
          >
            {saving
              ? 'Submitting…'
              : uploadingCount > 0
                ? 'Waiting for uploads…'
                : 'Submit Ticket'}
          </JobBtn>
        </div>
      </form>
    </div>
  );
}

const TICKET_PAGE = 20;

function MyTickets() {
  const [activeTab, setActiveTab] = useState('all');
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const tabDef = TICKET_TABS.find((t) => t.key === activeTab) || TICKET_TABS[0];

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api.support
      .list({ ...tabDef.query, limit: TICKET_PAGE, offset }, controller.signal)
      .then(setResult)
      .catch((err) => {
        if (err?.name !== 'AbortError') setError(err?.message || 'Could not load your tickets.');
      });
    return () => controller.abort();
  }, [offset, reloadKey, tabDef]);

  const selectTab = (key) => {
    setActiveTab(key);
    setOffset(0);
    setResult(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Ticket status filters" className="flex flex-wrap gap-1.5">
          {TICKET_TABS.map((tab) => {
            const selected = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => selectTab(tab.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selected
                    ? 'bg-[#0F1B2D] text-white'
                    : 'border border-[#E5E1D8] bg-white text-[#4A5568] hover:bg-[#FAF8F4]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {error ? (
        <ErrorBlock
          title="Could not load your tickets"
          message={error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : !result ? (
        <LoadingBlock label="Loading your tickets" />
      ) : result.items.length === 0 ? (
        <EmptyBlock
          title={activeTab === 'all' ? 'You have no support tickets' : 'No tickets in this status'}
          hint="Use Raise a ticket above if you need help from our team."
        />
      ) : (
        <div className="rounded-xl border border-[#E5E1D8] bg-white shadow-sm">
          <h2 className="px-4 pt-4 pb-2 text-sm font-bold text-[#0F1B2D]">My tickets</h2>
          <ul>
            {result.items.map((t) => (
              <li key={t.id} className="border-t border-[#E5E1D8]">
                <Link
                  href={`/help/tickets/${t.id}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#FAF8F4]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-[#B8955A]">{t.ticket_number}</span>
                      <StatusPill status={t.status} />
                    </div>
                    <p className="text-xs font-semibold text-[#0F1B2D] truncate mt-0.5">{t.subject}</p>
                    <p className="text-[11px] text-[#6B7280]">
                      {t.category?.label ? `${t.category.label} · ` : ''}Updated {fmtDateTime(t.updated_at)}
                    </p>
                  </div>
                  <ChevronRight size={14} className="text-[#A0A7B4] shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
          {result.total > TICKET_PAGE && (
            <div className="flex items-center justify-between border-t border-[#E5E1D8] px-4 py-3 text-xs text-[#6B7280]">
              <span>
                {offset + 1}–{offset + result.items.length} of {result.total}
              </span>
              <div className="flex gap-2">
                <JobBtn
                  secondary
                  small
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - TICKET_PAGE))}
                >
                  Previous
                </JobBtn>
                <JobBtn
                  secondary
                  small
                  disabled={offset + result.items.length >= result.total}
                  onClick={() => setOffset(offset + TICKET_PAGE)}
                >
                  Next
                </JobBtn>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TicketThread({ ticketId }) {
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [reply, setReply] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [downloadError, setDownloadError] = useState('');
  const [liveNotice, setLiveNotice] = useState('');

  useEffect(() => {
    if (!ticketId) return undefined;
    const controller = new AbortController();
    setError('');
    api.support
      .get(ticketId, controller.signal)
      .then(setTicket)
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setError(
            err?.status === 404
              ? 'We could not find this ticket.'
              : err?.message || 'Could not load this ticket.',
          );
        }
      });
    return () => controller.abort();
  }, [ticketId, reloadKey]);

  // 15s visibility-aware polling using `since` -> 304
  useEffect(() => {
    if (!ticketId || !ticket?.updated_at) return undefined;
    let activeController = null;

    const pollNow = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      activeController?.abort();
      activeController = new AbortController();
      api.support
        .poll(ticketId, { since: ticket.updated_at }, activeController.signal)
        .then((updated) => {
          if (updated) {
            setTicket(updated);
            setLiveNotice('Ticket thread updated.');
          }
        })
        .catch(() => {});
    };

    const interval = setInterval(pollNow, 15000);
    const onVis = () => {
      if (document.visibilityState === 'visible') pollNow();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
      activeController?.abort();
    };
  }, [ticketId, ticket?.updated_at]);

  const existingAttachmentCount = useMemo(
    () => (ticket?.messages || []).reduce((sum, m) => sum + (m.attachments?.length || 0), 0),
    [ticket],
  );

  const uploadingCount = attachments.filter((a) => a.status === 'uploading').length;
  const attachmentErrors = attachments.some((a) => a.status === 'error');
  const readyFileIds = attachments
    .filter((a) => a.status === 'ready' && a.fileId)
    .map((a) => a.fileId);

  const send = useCallback(
    async (e) => {
      e.preventDefault();
      if (saving || uploadingCount > 0 || attachmentErrors) return;
      if (!reply.trim()) {
        setErrors({ body: 'Write a reply first.' });
        return;
      }
      setSaving(true);
      setErrors({});
      setFormError('');
      try {
        const updated = await api.support.reply(ticketId, {
          body: reply.trim(),
          attachment_file_ids: readyFileIds,
        });
        setTicket(updated);
        setReply('');
        setAttachments([]);
      } catch (err) {
        const fields = fieldErrorsFrom(err);
        setErrors(fields);
        if (!fields.body && !fields.attachment_file_ids) {
          setFormError(err?.message || 'Your reply could not be sent.');
        }
      } finally {
        setSaving(false);
      }
    },
    [attachmentErrors, readyFileIds, reply, saving, ticketId, uploadingCount],
  );

  const handleDownload = async (fileId) => {
    setDownloadingId(fileId);
    setDownloadError('');
    try {
      const { download_url } = await api.support.downloadAttachment(ticketId, fileId);
      window.open(download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setDownloadError(
        err instanceof ApiError
          ? err.message
          : 'Could not download attachment. Please try again.',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const back = (
    <Link
      href="/help/tickets"
      className="inline-flex items-center gap-1 text-xs text-[#6B7280] hover:text-[#0F1B2D]"
    >
      <ArrowLeft size={13} /> My tickets
    </Link>
  );

  if (error) {
    return (
      <div className="space-y-3">
        {back}
        <ErrorBlock
          title="Could not load this ticket"
          message={error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      </div>
    );
  }
  if (!ticket) return <LoadingBlock label="Loading ticket" />;

  return (
    <div className="space-y-3">
      {back}
      <p className="sr-only" aria-live="polite">
        {liveNotice}
      </p>

      <div className="rounded-xl border border-[#E5E1D8] bg-white p-5 shadow-sm space-y-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] text-[#B8955A]">{ticket.ticket_number}</span>
            <StatusPill status={ticket.status} />
            {ticket.category?.label && (
              <span className="text-[11px] text-[#6B7280]">{ticket.category.label}</span>
            )}
          </div>
          <h2 className="text-base font-serif font-bold text-[#0F1B2D] mt-1">{ticket.subject}</h2>
        </div>

        {downloadError && (
          <p role="alert" className="text-xs text-[#B42318]">
            {downloadError}
          </p>
        )}

        <div className="space-y-3">
          {ticket.messages.map((m) => (
            <div
              key={m.id}
              className={`p-3 rounded-xl border text-xs leading-relaxed ${
                m.from_staff
                  ? 'border-[#B8955A]/30 bg-[#FAF8F4] sm:ml-6'
                  : 'border-[#E5E1D8] bg-white sm:mr-6'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-[#0F1B2D] inline-flex items-center gap-1">
                  {m.from_staff && <MessageCircle size={12} className="text-[#B8955A]" />}
                  {m.from_staff ? 'Forma support' : 'You'}
                </span>
                <span className="text-[11px] text-[#A0A7B4]">{fmtDateTime(m.created_at)}</span>
              </div>
              <p className="text-[#0F1B2D] whitespace-pre-wrap">{m.body}</p>
              <SupportAttachmentChips
                attachments={m.attachments}
                onDownload={handleDownload}
                downloadingId={downloadingId}
              />
            </div>
          ))}
        </div>

        {ticket.status === 'closed' ? (
          <p className="text-xs text-[#6B7280] border-t border-[#E5E1D8] pt-3">
            This ticket is closed.{' '}
            <Link href="/help/tickets/new" className="font-semibold text-[#0F1B2D] underline">
              Open a new ticket
            </Link>{' '}
            if you still need help.
          </p>
        ) : (
          <form onSubmit={send} className="border-t border-[#E5E1D8] pt-3 space-y-3">
            <div>
              <label
                htmlFor="ticket-reply-box"
                className="block text-[11px] font-semibold text-[#4A5568] mb-1"
              >
                Reply
              </label>
              <textarea
                id="ticket-reply-box"
                rows={3}
                value={reply}
                maxLength={5000}
                onChange={(e) => setReply(e.target.value)}
                aria-invalid={Boolean(errors.body)}
                placeholder={
                  ticket.status === 'resolved'
                    ? 'Replying reopens this ticket…'
                    : 'Add more details or answer our question…'
                }
                className="w-full p-3 rounded-lg border border-[#E5E1D8] bg-white text-xs text-[#0F1B2D] focus:border-[#B8955A] focus:outline-none"
              />
              {ticket.status === 'resolved' && (
                <p className="mt-1 text-[11px] text-[#286749]">
                  This ticket is marked resolved. Sending a reply will reopen it.
                </p>
              )}
              <FieldError>{errors.body}</FieldError>
            </div>

            <SupportAttachmentUploader
              items={attachments}
              onChange={setAttachments}
              disabled={saving}
              existingTicketCount={existingAttachmentCount}
            />
            <FieldError>{errors.attachment_file_ids}</FieldError>

            {formError && (
              <p role="alert" className="text-xs text-[#B42318]">
                {formError}
              </p>
            )}
            <div className="flex justify-end">
              <JobBtn
                primary
                small
                type="submit"
                disabled={saving || uploadingCount > 0 || attachmentErrors}
              >
                {saving
                  ? 'Sending…'
                  : uploadingCount > 0
                    ? 'Waiting for uploads…'
                    : 'Send reply'}
              </JobBtn>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
