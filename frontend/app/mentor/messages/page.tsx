'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AppShell,
  Avatar,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  FilterChips,
  Icon,
  Modal,
  PageHeader,
  ProgressBar,
  ToastProvider,
  useToast,
} from '@/components/ui/index';

type MessageEntry = ['system' | 'them' | 'me', string];

interface MentorThread {
  id: string;
  name: string;
  logo: string;
  sub: string;
  type: string;
  preview: string;
  time: string;
  unread: number;
  stage: string;
  archived?: boolean;
  messages: MessageEntry[];
}

const INITIAL_THREADS: MentorThread[] = [
  {
    id: 'acme',
    name: 'Acme Studio',
    logo: 'A',
    sub: 'Prototype · Active',
    type: 'Startup',
    preview: 'Thanks, I’ve uploaded the latest customer interviews.',
    time: '10:42 AM',
    unread: 2,
    stage: 'Prototype',
    messages: [
      ['system', 'Session booked for Thu, Nov 12 at 4:00 PM'],
      ['them', 'Hi Rhea, we have completed 8 customer interviews. I’m sharing the notes now.'],
      ['me', 'Great progress. Please highlight the pricing objections before our session.'],
      ['them', 'Thanks, I’ve uploaded the latest customer interviews.'],
    ],
  },
  {
    id: 'green',
    name: 'GreenLedger',
    logo: 'G',
    sub: 'Idea · Active',
    type: 'Sign-offs',
    preview: 'Could you review the market validation item?',
    time: 'Yesterday',
    unread: 0,
    stage: 'Idea',
    messages: [
      ['them', 'We have added the interview evidence for market validation. Could you review it?'],
    ],
  },
  {
    id: 'orbit',
    name: 'OrbitPay',
    logo: 'O',
    sub: 'Request · Pending',
    type: 'Startups',
    preview: 'We’d love to discuss pricing and sales process.',
    time: 'Nov 03',
    unread: 0,
    stage: 'Prototype',
    messages: [['them', 'We’d love to discuss pricing and sales process.']],
  },
  {
    id: 'support',
    name: 'Forma Support',
    logo: 'F',
    sub: 'Ticket #FM-2081 · In progress',
    type: 'Admin and support',
    preview: 'We’re reviewing your payout verification question.',
    time: 'Nov 02',
    unread: 0,
    stage: 'Support',
    messages: [['them', 'We’re reviewing your payout verification question.']],
  },
  {
    id: 'cohort',
    name: 'Cohortly',
    logo: 'C',
    sub: 'Early revenue · Paused',
    type: 'Sessions',
    preview: 'Session summary submitted · thank you.',
    time: 'Oct 28',
    unread: 0,
    stage: 'Early revenue',
    messages: [
      ['system', 'Session summary submitted: Operations advisory'],
      ['them', 'Thanks for the summary.'],
    ],
  },
];

const THREAD_FILTERS = [
  { value: 'All', label: 'All' },
  { value: 'Startups', label: 'Startups' },
  { value: 'Sessions', label: 'Sessions' },
  { value: 'Sign-offs', label: 'Sign-offs' },
  { value: 'Admin and support', label: 'Support' },
  { value: 'Unread', label: 'Unread' },
  { value: 'Archived', label: 'Archived' },
];

const QUICK_PROMPTS = [
  'Prep for our next session',
  'Following up on the deliverable',
  'Request a document',
  'Session summary shared',
  'Sign-off request needs changes',
];

function MentorMessagesInner() {
  const { toast } = useToast();
  const [threads, setThreads] = useState<MentorThread[]>(INITIAL_THREADS);
  const [active, setActive] = useState('acme');
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [text, setText] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);

  const thread = threads.find((t) => t.id === active) || threads[0];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return threads.filter((t) => {
      const match =
        filter === 'All' ||
        (filter === 'Unread' && t.unread > 0) ||
        (filter === 'Archived' && t.archived) ||
        filter === t.type ||
        (filter === 'Startups' && t.type === 'Startup');
      return match && (!q || `${t.name} ${t.preview}`.toLowerCase().includes(q));
    });
  }, [threads, filter, query]);

  const sendMessage = () => {
    if (!text.trim()) return;
    setThreads((prev) =>
      prev.map((t) =>
        t.id === active
          ? {
              ...t,
              preview: text.trim(),
              time: 'Now',
              messages: [...t.messages, ['me', text.trim()]],
            }
          : t,
      ),
    );
    setText('');
    toast({ title: 'Message sent.' });
  };

  return (
    <AppShell role="mentor">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--fm-gap)' }}>
        <PageHeader
          breadcrumbs={[{ label: 'Mentor workspace', href: '/mentor/dashboard' }, { label: 'Messages' }]}
          title="Messages"
          subtitle="Secure conversations with your startups and the Forma team."
          actions={
            <Button variant="primary" onClick={() => setComposeOpen(true)}>
              <Icon name="add" size={14} />
              New message
            </Button>
          }
        />

        <Banner
          action={
            <Link href="/mentor/settings" className="fm-btn fm-btn--light">
              View application status
            </Link>
          }
        >
          <strong>Your mentor profile is under review.</strong> Messages are limited to admin and support until your profile is approved. Other mentor tools remain available.
        </Banner>

        <div
          className="grid min-h-[620px] overflow-hidden border"
          style={{
            borderRadius: 'var(--fm-r-lg)',
            borderColor: 'var(--fm-border)',
            background: 'var(--fm-surface)',
            gridTemplateColumns: 'minmax(260px, 290px) minmax(0, 1fr) minmax(240px, 270px)',
          }}
        >
          <section
            className="flex flex-col border-r"
            style={{ borderColor: 'var(--fm-border)' }}
          >
            <div className="space-y-3 border-b p-3.5" style={{ borderColor: 'var(--fm-border)' }}>
              <div className="relative">
                <Icon
                  name="search"
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                />
                <input
                  aria-label="Search conversations"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search conversations"
                  className="fm-input"
                  style={{ paddingLeft: 34 }}
                />
              </div>
              <FilterChips
                ariaLabel="Filter message threads"
                value={filter}
                onChange={setFilter}
                options={THREAD_FILTERS}
              />
            </div>

            <div className="flex-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    icon="message"
                    title="No conversations"
                    description="Clear your search or filter to view all threads."
                    actionLabel="Reset"
                    onAction={() => {
                      setFilter('All');
                      setQuery('');
                    }}
                  />
                </div>
              ) : (
                filtered.map((t) => {
                  const isActive = active === t.id;
                  return (
                    <button
                      type="button"
                      key={t.id}
                      onClick={() => {
                        setActive(t.id);
                        setThreads((prev) =>
                          prev.map((a) => (a.id === t.id ? { ...a, unread: 0 } : a)),
                        );
                      }}
                      className="flex w-full gap-3 border-b p-3.5 text-left transition-colors"
                      style={{
                        borderColor: 'var(--fm-border)',
                        background: isActive ? 'var(--fm-green-soft)' : 'transparent',
                      }}
                    >
                      <Avatar name={t.name} size={38} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-1">
                          <strong className="truncate text-xs" style={{ color: 'var(--fm-ink)' }}>
                            {t.name}
                          </strong>
                          <small className="shrink-0 text-[11px]" style={{ color: 'var(--fm-muted)' }}>
                            {t.time}
                          </small>
                        </span>
                        <small className="block truncate text-xs" style={{ color: 'var(--fm-muted)' }}>
                          {t.preview}
                        </small>
                        <span className="mt-1 flex items-center gap-1.5">
                          <Badge variant={t.unread > 0 ? 'warn' : 'neutral'}>
                            {t.unread > 0 ? `${t.unread} new` : t.type}
                          </Badge>
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          <section className="flex min-h-[570px] flex-col">
            <header
              className="flex flex-wrap items-center justify-between gap-3 border-b p-4"
              style={{ borderColor: 'var(--fm-border)' }}
            >
              <div className="flex items-center gap-3">
                <Avatar name={thread.name} size={38} />
                <div>
                  <strong className="block text-sm" style={{ color: 'var(--fm-ink)' }}>
                    {thread.name}
                  </strong>
                  <small className="text-xs" style={{ color: 'var(--fm-muted)' }}>
                    {thread.sub}
                  </small>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href={thread.id === 'acme' ? '/mentor/startups/mentorship-01' : '/mentor/startups'}
                  className="fm-btn fm-btn--light"
                >
                  Open workspace
                </Link>
                <Button variant="primary" onClick={() => toast({ title: 'Session booking opened.' })}>
                  Book session
                </Button>
              </div>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto p-4" style={{ background: 'var(--fm-bg)' }}>
              {thread.messages.map(([who, msg], i) =>
                who === 'system' ? (
                  <div key={i} className="flex justify-center">
                    <Badge variant="neutral">{msg}</Badge>
                  </div>
                ) : (
                  <div key={i} className={`max-w-[82%] ${who === 'me' ? 'ml-auto' : ''}`}>
                    <div
                      className="p-3 text-xs leading-relaxed"
                      style={{
                        borderRadius: 'var(--fm-r-sm)',
                        background: who === 'me' ? 'var(--fm-green)' : 'var(--fm-surface)',
                        color: who === 'me' ? '#FFFFFF' : 'var(--fm-ink)',
                        border: who === 'me' ? 'none' : '1px solid var(--fm-border)',
                      }}
                    >
                      {msg}
                    </div>
                    <div
                      className={`mt-1 flex items-center gap-2 text-[11px] ${who === 'me' ? 'justify-end' : ''}`}
                      style={{ color: 'var(--fm-muted)' }}
                    >
                      <span>{who === 'me' ? 'You · 9:42 AM' : 'Founder · 10:42 AM'}</span>
                      <button
                        type="button"
                        onClick={() => toast({ title: 'Saved as a private mentor note.' })}
                        className="underline hover:opacity-80"
                      >
                        Save as private note
                      </button>
                    </div>
                  </div>
                ),
              )}
            </div>

            <div className="border-t p-3.5" style={{ borderColor: 'var(--fm-border)' }}>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((x) => (
                  <button
                    type="button"
                    key={x}
                    onClick={() => setText(x)}
                    className="rounded-full border px-2.5 py-1 text-[11px]"
                    style={{
                      borderColor: 'var(--fm-border)',
                      background: 'var(--fm-bg)',
                      color: 'var(--fm-muted)',
                    }}
                  >
                    {x}
                  </button>
                ))}
              </div>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={5000}
                rows={2}
                placeholder="Write a secure message… (Press Enter to send)"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                className="fm-textarea"
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--fm-muted)' }}>
                  <button
                    type="button"
                    onClick={() => toast({ title: 'Attachment picker opened.' })}
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    <Icon name="upload" size={13} />
                    Attach
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      toast({ title: 'Insert menu: task, deliverable, session or readiness item.' })
                    }
                    className="inline-flex items-center gap-1 hover:underline"
                  >
                    <Icon name="add" size={13} />
                    Insert
                  </button>
                </div>
                <Button variant="primary" onClick={sendMessage}>
                  Send
                  <Icon name="next" size={13} />
                </Button>
              </div>
            </div>
          </section>

          <aside
            className="hidden space-y-4 border-l p-4 lg:block"
            style={{ borderColor: 'var(--fm-border)' }}
          >
            <Card>
              <div className="flex items-center gap-2.5">
                <Avatar name={thread.name} size={36} />
                <div>
                  <strong className="block text-xs" style={{ color: 'var(--fm-ink)' }}>
                    {thread.name}
                  </strong>
                  <small className="text-xs" style={{ color: 'var(--fm-muted)' }}>
                    {thread.stage} · Active
                  </small>
                </div>
              </div>
              <div className="mt-3 space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span style={{ color: 'var(--fm-muted)' }}>Readiness score</span>
                  <strong style={{ color: 'var(--fm-ink)' }}>72 / 100</strong>
                </div>
                <ProgressBar value={72} label="Readiness score" />
              </div>
              <p className="mt-2 text-xs" style={{ color: 'var(--fm-muted)' }}>
                Sign-offs · 4 of 6
              </p>
            </Card>

            <Card>
              <p className="text-xs font-semibold" style={{ color: 'var(--fm-ink)' }}>
                Mentorship
              </p>
              <p className="mt-1.5 text-xs" style={{ color: 'var(--fm-muted)' }}>
                Active · Fortnightly
              </p>
              <p className="mt-1 text-xs" style={{ color: 'var(--fm-muted)' }}>
                Next session · Thu, Nov 12 · 4:00 PM
              </p>
              <Link
                href="/mentor/startups/mentorship-01"
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                style={{ color: 'var(--fm-green)' }}
              >
                Open workspace
                <Icon name="next" size={12} />
              </Link>
            </Card>

            <Card>
              <p className="mb-2.5 text-xs font-semibold" style={{ color: 'var(--fm-ink)' }}>
                Shared files
              </p>
              <div className="space-y-2">
                {['Customer interviews.pdf', 'Pitch deck v3.pdf', 'Session summary.docx'].map((x) => (
                  <button
                    type="button"
                    key={x}
                    onClick={() => toast({ title: 'Shared file preview opened.' })}
                    className="flex w-full items-center gap-2 text-left text-xs hover:underline"
                    style={{ color: 'var(--fm-ink)' }}
                  >
                    <Icon name="documents" size={14} />
                    <span className="truncate">{x}</span>
                  </button>
                ))}
              </div>
            </Card>
          </aside>
        </div>
      </div>

      <Modal
        open={composeOpen}
        onOpenChange={setComposeOpen}
        title="New message"
        description="Start a direct conversation with a startup or Forma Support."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setComposeOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                toast({ title: 'Message sent.' });
                setComposeOpen(false);
              }}
            >
              Send message
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm">
          <div>
            <label htmlFor="msg-recipient" className="mb-1.5 block text-xs font-medium">
              Recipient
            </label>
            <select id="msg-recipient" className="fm-select w-full">
              <option>Acme Studio (Aarav Kapoor)</option>
              <option>GreenLedger</option>
              <option>Forma Support</option>
            </select>
          </div>
          <div>
            <label htmlFor="msg-body" className="mb-1.5 block text-xs font-medium">
              Message
            </label>
            <textarea
              id="msg-body"
              rows={4}
              placeholder="Write your message…"
              className="fm-textarea"
            />
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}

export default function MentorMessagesPage() {
  return (
    <ToastProvider>
      <MentorMessagesInner />
    </ToastProvider>
  );
}
