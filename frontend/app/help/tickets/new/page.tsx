'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import { fieldErrorsFrom } from '@/components/async-state';
import { SupportAttachmentUploader } from '@/components/support-attachments';
import type { FormaRole } from '@/components/ui/AppShell';
import {
  AppShell,
  Banner,
  Button,
  Card,
  PageHeader,
} from '@/components/ui/index';
import { NewSupportTicketSkeletonContent } from './loading';

interface SupportCategory {
  id: string;
  key: string;
  label: string;
}

interface OrgItem {
  id: string;
  name: string;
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

const SupportUploader = SupportAttachmentUploader as unknown as React.ComponentType<{
  items: AttachmentUploadItem[];
  onChange: (items: AttachmentUploadItem[]) => void;
  disabled?: boolean;
}>;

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

function NewTicketContent() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading: authLoading } = useAuth() as unknown as {
    user: { primary_role?: string } | null;
    loading: boolean;
  };
  const userRole = user?.primary_role || null;

  useEffect(() => {
    if (!authLoading && !user) {
      const target = pathname || '/help/tickets/new';
      router.replace(`/login?next=${encodeURIComponent(target)}`);
    }
  }, [authLoading, pathname, router, user]);

  const [categories, setCategories] = useState<SupportCategory[]>([]);
  const [orgs, setOrgs] = useState<OrgItem[]>([]);
  const [subject, setSubject] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<AttachmentUploadItem[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return undefined;
    const controller = new AbortController();
    api.support
      .categories(controller.signal)
      .then((res) => {
        const items = (res as { items: SupportCategory[] }).items || [];
        const sorted = [...items].sort((a, b) => {
          const aMatch = userRole && a.key.includes(userRole) ? 0 : 1;
          const bMatch = userRole && b.key.includes(userRole) ? 0 : 1;
          return aMatch - bMatch || a.label.localeCompare(b.label);
        });
        setCategories(sorted);
      })
      .catch(() => {});

    api.organizations
      .mine(controller.signal)
      .then((list) => setOrgs(Array.isArray(list) ? (list as OrgItem[]) : []))
      .catch(() => setOrgs([]));

    return () => controller.abort();
  }, [user, userRole]);

  const uploadingCount = attachments.filter((a) => a.status === 'uploading').length;
  const attachmentErrors = attachments.some((a) => a.status === 'error');
  const readyFileIds = attachments
    .filter((a) => a.status === 'ready' && a.fileId)
    .map((a) => a.fileId as string);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploadingCount > 0 || attachmentErrors) return;

    const nextErrors: Record<string, string> = {};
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
      const ticket = (await api.support.create({
        subject: subject.trim(),
        body: body.trim(),
        category_id: categoryId || null,
        organization_id: organizationId || null,
        attachment_file_ids: readyFileIds,
      })) as { id: string };
      router.push(`/help/tickets/${ticket.id}`);
    } catch (err: unknown) {
      const fields = fieldErrorsFrom(err) as Record<string, string>;
      setErrors(fields);
      if (
        !['subject', 'body', 'category_id', 'organization_id', 'attachment_file_ids'].some(
          (k) => fields[k]
        )
      ) {
        setFormError(err instanceof Error ? err.message : 'The ticket could not be sent.');
      }
      setSaving(false);
    }
  };

  if (authLoading || !user) {
    return (
      <RoleShell role={userRole}>
        <NewSupportTicketSkeletonContent />
      </RoleShell>
    );
  }

  return (
    <RoleShell role={userRole}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Help Center', href: '/help' },
            { label: 'My tickets', href: '/help/tickets' },
            { label: 'New ticket' },
          ]}
          title="Raise a support ticket"
          subtitle="Share details and optional screenshots or documents so our support team can help quickly."
          actions={
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Link href="/help">
                <Button variant="ghost">Help articles</Button>
              </Link>
              <Link href="/help/tickets">
                <Button variant="light">My tickets</Button>
              </Link>
            </div>
          }
        />

        <Card>
          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }} noValidate>
            <div>
              <label
                htmlFor="ticket-subject"
                style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}
              >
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
                className="fm-input"
              />
              <FieldErr message={errors.subject} />
            </div>

            <div className="fm-row">
              <div className={orgs.length > 0 ? 'fm-col-6' : 'fm-col-12'}>
                <label
                  htmlFor="ticket-category"
                  style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}
                >
                  Category
                </label>
                <select
                  id="ticket-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  aria-invalid={Boolean(errors.category_id)}
                  className="fm-input"
                >
                  <option value="">Not sure</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <FieldErr message={errors.category_id} />
              </div>

              {orgs.length > 0 && (
                <div className="fm-col-6">
                  <label
                    htmlFor="ticket-org"
                    style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}
                  >
                    Organization (optional)
                  </label>
                  <select
                    id="ticket-org"
                    value={organizationId}
                    onChange={(e) => setOrganizationId(e.target.value)}
                    aria-invalid={Boolean(errors.organization_id)}
                    className="fm-input"
                  >
                    <option value="">Personal account</option>
                    {orgs.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                  <FieldErr message={errors.organization_id} />
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="ticket-body"
                style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}
              >
                Details
              </label>
              <textarea
                id="ticket-body"
                rows={5}
                value={body}
                maxLength={5000}
                onChange={(e) => setBody(e.target.value)}
                aria-invalid={Boolean(errors.body)}
                placeholder="Describe what happened, what you expected, and any relevant IDs or steps…"
                className="fm-input"
                style={{ height: 'auto', paddingTop: 10, paddingBottom: 10 }}
              />
              <FieldErr message={errors.body} />
            </div>

            <div>
              <SupportUploader
                items={attachments}
                onChange={setAttachments}
                disabled={saving}
              />
              <FieldErr message={errors.attachment_file_ids} />
            </div>

            {formError && <Banner>{formError}</Banner>}

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'flex-end',
                gap: 8,
                paddingTop: 12,
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <Link href="/help/tickets">
                <Button variant="light">Cancel</Button>
              </Link>
              <Button
                type="submit"
                variant="primary"
                disabled={saving || uploadingCount > 0 || attachmentErrors}
              >
                {saving
                  ? 'Sending…'
                  : uploadingCount > 0
                    ? 'Waiting for uploads…'
                    : 'Submit ticket'}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </RoleShell>
  );
}

export default function NewSupportTicketPage() {
  return (
    <Suspense fallback={<NewSupportTicketSkeletonContent />}>
      <NewTicketContent />
    </Suspense>
  );
}
