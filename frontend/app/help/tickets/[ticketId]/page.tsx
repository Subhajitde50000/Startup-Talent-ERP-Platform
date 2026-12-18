'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import { fieldErrorsFrom } from '@/components/async-state';
import { SupportAttachmentChips, SupportAttachmentUploader } from '@/components/support-attachments';
import type { FormaRole } from '@/components/ui/AppShell';
import {
  AppShell,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  Icon,
  PageHeader,
} from '@/components/ui/index';
import { SupportTicketDetailSkeletonContent } from './loading';

interface TicketAttachment {
  id: string;
  filename: string;
  size_bytes?: number;
}

interface TicketMessage {
  id: string;
  from_staff: boolean;
  body: string;
  created_at: string;
  attachments?: TicketAttachment[];
}

interface TicketDetail {
  id: string;
  ticket_number: string;
  subject: string;
  status: string;
  updated_at?: string;
  category?: { label?: string } | null;
  messages: TicketMessage[];
}

interface AttachmentUploadItem {
  status: string;
  fileId?: string;
}

const SHELL_ROLES = new Set<FormaRole>([
  'startup',
  'mentor',
  'investor',
  'employer',
  'jobseeker',
]);

const STATUS_TEXT: Record<string, string> = {
  new: 'Received',
  open: 'In progress',
  pending: 'Waiting for you',
  on_hold: 'On hold',
  escalated: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

const SupportChips = SupportAttachmentChips as unknown as React.ComponentType<{
  attachments?: TicketAttachment[];
  onDownload: (fileId: string) => void;
  downloadingId: string | null;
}>;

const SupportUploader = SupportAttachmentUploader as unknown as React.ComponentType<{
  items: AttachmentUploadItem[];
  onChange: (items: AttachmentUploadItem[]) => void;
  disabled?: boolean;
  existingTicketCount?: number;
}>;

function fmtDateTime(value?: string): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function statusBadgeVariant(status: string): 'soft' | 'warn' | 'neutral' {
  if (status === 'resolved') return 'soft';
  if (status === 'pending' || status === 'escalated') return 'warn';
  return 'neutral';
}

function RoleShell({
  role,
  children,
}: {
  role?: string | null;
  children: React.ReactNode;
}) {
  if (role && SHELL_ROLES.has(role as FormaRole)) {
    return <AppShell role={role as FormaRole}>{children}</AppShell>;
  }
  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-canvas, #FAF8F4)',
        color: 'var(--text-primary, #0F1B2D)',
        padding: '28px 16px 48px',
      }}
    >
      <main style={{ maxWidth: 1040, margin: '0 auto' }}>{children}</main>
    </div>
  );
}

function FieldErr({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" style={{ margin: '4px 0 0', fontSize: 11, color: '#be123c' }}>
      {message}
    </p>
  );
}

function TicketThreadContent() {
  const params = useParams();
  const ticketId = typeof params?.ticketId === 'string' ? params.ticketId : undefined;
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading: authLoading } = useAuth() as unknown as {
    user: { primary_role?: string } | null;
    loading: boolean;
  };
  const userRole = user?.primary_role || null;

  useEffect(() => {
    if (!authLoading && !user) {
      const target = pathname || '/help/tickets';
      router.replace(`/login?next=${encodeURIComponent(target)}`);
    }
  }, [authLoading, pathname, router, user]);

  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [reply, setReply] = useState('');
  const [attachments, setAttachments] = useState<AttachmentUploadItem[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState('');
  const [liveNotice, setLiveNotice] = useState('');

  useEffect(() => {
    if (!user || !ticketId) return undefined;
    const controller = new AbortController();
    setError('');
    api.support
      .get(ticketId, controller.signal)
      .then((res) => setTicket(res as TicketDetail))
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name !== 'AbortError') {
          const status = (err as { status?: number })?.status;
          setError(
            status === 404
              ? 'We could not find this ticket.'
              : err instanceof Error
                ? err.message
                : 'Could not load this ticket.'
          );
        }
      });
    return () => controller.abort();
  }, [ticketId, reloadKey, user]);

  // 15s visibility-aware polling using `since` -> 304
  useEffect(() => {
    if (!user || !ticketId || !ticket?.updated_at) return undefined;
    let activeController: AbortController | null = null;
    const updatedAt = ticket.updated_at;

    const pollNow = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      activeController?.abort();
      activeController = new AbortController();
      api.support
        .poll(ticketId, { since: updatedAt }, activeController.signal)
        .then((updated) => {
          if (updated) {
            setTicket(updated as TicketDetail);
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
  }, [ticketId, ticket?.updated_at, user]);

  const existingAttachmentCount = useMemo(
    () => (ticket?.messages || []).reduce((sum, m) => sum + (m.attachments?.length || 0), 0),
    [ticket]
  );

  const uploadingCount = attachments.filter((a) => a.status === 'uploading').length;
  const attachmentErrors = attachments.some((a) => a.status === 'error');
  const readyFileIds = useMemo(
    () => attachments.filter((a) => a.status === 'ready' && a.fileId).map((a) => a.fileId as string),
    [attachments]
  );

  const send = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!ticketId || saving || uploadingCount > 0 || attachmentErrors) return;
      if (!reply.trim()) {
        setErrors({ body: 'Write a reply first.' });
        return;
      }
      setSaving(true);
      setErrors({});
      setFormError('');
      try {
        const updated = (await api.support.reply(ticketId, {
          body: reply.trim(),
          attachment_file_ids: readyFileIds,
        })) as TicketDetail;
        setTicket(updated);
        setReply('');
        setAttachments([]);
      } catch (err: unknown) {
        const fields = fieldErrorsFrom(err) as Record<string, string>;
        setErrors(fields);
        if (!fields.body && !fields.attachment_file_ids) {
          setFormError(err instanceof Error ? err.message : 'Your reply could not be sent.');
        }
      } finally {
        setSaving(false);
      }
    },
    [attachmentErrors, readyFileIds, reply, saving, ticketId, uploadingCount]
  );

  const handleDownload = async (fileId: string) => {
    if (!ticketId) return;
    setDownloadingId(fileId);
    setDownloadError('');
    try {
      const { download_url } = (await api.support.downloadAttachment(ticketId, fileId)) as {
        download_url: string;
      };
      window.open(download_url, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      setDownloadError(
        err instanceof ApiError
          ? err.message
          : 'Could not download attachment. Please try again.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  if (authLoading || !user) {
    return (
      <RoleShell role={userRole}>
        <SupportTicketDetailSkeletonContent />
      </RoleShell>
    );
  }

  return (
    <RoleShell role={userRole}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <p className="fm-sr-only" aria-live="polite">
          {liveNotice}
        </p>

        <PageHeader
          breadcrumbs={[
            { label: 'Help Center', href: '/help' },
            { label: 'My tickets', href: '/help/tickets' },
            { label: ticket ? ticket.ticket_number : 'Ticket' },
          ]}
          title={ticket ? ticket.subject : error ? 'Ticket unavailable' : 'Loading ticket…'}
          subtitle={
            ticket
              ? `${ticket.ticket_number}${ticket.category?.label ? ` · ${ticket.category.label}` : ''}`
              : undefined
          }
          actions={
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Link href="/help">
                <Button variant="ghost">Help articles</Button>
              </Link>
              <Link href="/help/tickets">
                <Button variant="light">My tickets</Button>
              </Link>
              <Link href="/help/tickets/new">
                <Button variant="primary">
                  <Icon name="add" size={14} />
                  <span>Raise a ticket</span>
                </Button>
              </Link>
            </div>
          }
        />

        {error ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Banner
              action={
                <Button variant="sm" onClick={() => setReloadKey((k) => k + 1)}>
                  Retry
                </Button>
              }
            >
              {error}
            </Banner>
            <Card>
              <EmptyState
                icon="help"
                title="Could not load this ticket"
                description="Return to My tickets to view your active support requests."
                actionLabel="My tickets"
                actionHref="/help/tickets"
              />
            </Card>
          </div>
        ) : !ticket ? (
          <SupportTicketDetailSkeletonContent />
        ) : (
          <Card>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <Badge variant="neutral">{ticket.ticket_number}</Badge>
                <Badge variant={statusBadgeVariant(ticket.status)}>
                  {STATUS_TEXT[ticket.status] || ticket.status}
                </Badge>
                {ticket.category?.label && <Badge variant="neutral">{ticket.category.label}</Badge>}
              </div>

              {downloadError && <Banner>{downloadError}</Banner>}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {ticket.messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      border: '1px solid var(--border-subtle)',
                      background: m.from_staff ? 'var(--bg-muted)' : 'var(--bg-surface)',
                      marginLeft: m.from_staff ? 16 : 0,
                      marginRight: m.from_staff ? 0 : 16,
                      fontSize: 13,
                      lineHeight: 1.55,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        marginBottom: 6,
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontWeight: 700,
                          color: 'var(--text-primary)',
                        }}
                      >
                        {m.from_staff && <Icon name="message" size={14} />}
                        <span>{m.from_staff ? 'Forma support' : 'You'}</span>
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {fmtDateTime(m.created_at)}
                      </span>
                    </div>
                    <p style={{ margin: 0, whiteSpace: 'pre-wrap', color: 'var(--text-primary)' }}>
                      {m.body}
                    </p>
                    <SupportChips
                      attachments={m.attachments}
                      onDownload={handleDownload}
                      downloadingId={downloadingId}
                    />
                  </div>
                ))}
              </div>

              {ticket.status === 'closed' ? (
                <div
                  style={{
                    paddingTop: 14,
                    borderTop: '1px solid var(--border-subtle)',
                    fontSize: 12,
                    color: 'var(--text-muted)',
                  }}
                >
                  This ticket is closed.{' '}
                  <Link href="/help/tickets/new" style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                    Open a new ticket
                  </Link>{' '}
                  if you still need help.
                </div>
              ) : (
                <form
                  onSubmit={send}
                  style={{
                    paddingTop: 14,
                    borderTop: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div>
                    <label
                      htmlFor="ticket-reply-box"
                      style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}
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
                      className="fm-input"
                      style={{ height: 'auto', paddingTop: 10, paddingBottom: 10 }}
                    />
                    {ticket.status === 'resolved' && (
                      <p style={{ margin: '4px 0 0', fontSize: 11, color: '#286749' }}>
                        This ticket is marked resolved. Sending a reply will reopen it.
                      </p>
                    )}
                    <FieldErr message={errors.body} />
                  </div>

                  <div>
                    <SupportUploader
                      items={attachments}
                      onChange={setAttachments}
                      disabled={saving}
                      existingTicketCount={existingAttachmentCount}
                    />
                    <FieldErr message={errors.attachment_file_ids} />
                  </div>

                  {formError && <Banner>{formError}</Banner>}

                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={saving || uploadingCount > 0 || attachmentErrors}
                    >
                      {saving
                        ? 'Sending…'
                        : uploadingCount > 0
                          ? 'Waiting for uploads…'
                          : 'Send reply'}
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </Card>
        )}
      </div>
    </RoleShell>
  );
}

export default function SupportTicketDetailPage() {
  return (
    <Suspense fallback={<SupportTicketDetailSkeletonContent />}>
      <TicketThreadContent />
    </Suspense>
  );
}
