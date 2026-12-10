'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  api,
  ApiError,
  FILE_ACCEPT,
  type MentorshipFileRead,
} from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import {
  Badge,
  Banner,
  Button,
  EmptyState,
  Icon,
  SkeletonRow,
  useToast,
} from '@/components/ui/index';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface MentorshipFilesPanelProps {
  mentorshipId: string;
  role: 'startup' | 'mentor';
  startupOrgId?: string | null;
  canShare?: boolean;
}

export function MentorshipFilesPanel({
  mentorshipId,
  role,
  startupOrgId,
  canShare = true,
}: MentorshipFilesPanelProps) {
  const { toast } = useToast();
  const { user } = useAuth() as { user?: { id?: string } | null };

  const [files, setFiles] = useState<MentorshipFileRead[]>([]);
  const [agreementSigned, setAgreementSigned] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError('');
      try {
        const page = await api.mentorshipFiles.list(mentorshipId, signal);
        setFiles(page.items);
        setAgreementSigned(page.agreement_signed);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setError(err instanceof ApiError ? err.message : 'Could not load shared files.');
      } finally {
        setLoading(false);
      }
    },
    [mentorshipId]
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;

    setUploading(true);
    try {
      const uploaded =
        role === 'startup' && startupOrgId
          ? await api.files.uploadOrganization(startupOrgId, 'document', picked)
          : await api.files.uploadPersonal('document', picked);
      const shared = await api.mentorshipFiles.share(mentorshipId, uploaded.id);
      setFiles((prev) => [shared, ...prev.filter((f) => f.id !== shared.id)]);
      toast({ title: `Shared "${shared.file_name}".` });
    } catch (err: unknown) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not upload and share file.',
        variant: 'warn',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleOpen = async (item: MentorshipFileRead, inline: boolean) => {
    setBusyId(item.id);
    try {
      const res = await api.mentorshipFiles.downloadUrl(mentorshipId, item.id, inline);
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not open file.',
        variant: 'warn',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (item: MentorshipFileRead) => {
    setBusyId(item.id);
    try {
      await api.mentorshipFiles.unshare(mentorshipId, item.id);
      setFiles((prev) => prev.filter((f) => f.id !== item.id));
      toast({ title: `Removed "${item.file_name}".` });
    } catch (err: unknown) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not remove file.',
        variant: 'warn',
      });
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <SkeletonRow />
        <SkeletonRow />
      </div>
    );
  }

  if (error) {
    return (
      <Banner
        action={
          <Button variant="sm" onClick={() => void load()}>
            Retry
          </Button>
        }
      >
        {error}
      </Banner>
    );
  }

  if (role === 'mentor' && !agreementSigned) {
    return (
      <Banner>
        The mentorship agreement must be signed by both parties before shared startup files become visible here.
      </Banner>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {role === 'startup' && !agreementSigned && (
        <Banner>
          Files you share here will become visible to your mentor once both parties sign the mentorship agreement.
        </Banner>
      )}

      {canShare && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="fm-muted" style={{ fontSize: 13 }}>
            {role === 'startup'
              ? 'Share pitch decks, financials, or working documents with your mentor.'
              : 'Documents shared inside this mentorship engagement.'}
          </span>
          <label style={{ cursor: uploading ? 'not-allowed' : 'pointer' }}>
            <input
              type="file"
              accept={`${FILE_ACCEPT.document},${FILE_ACCEPT.image}`}
              disabled={uploading}
              onChange={(e) => void handleUpload(e)}
              style={{ display: 'none' }}
            />
            <span className="fm-btn fm-btn--primary fm-btn--sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon name="upload" size={14} />
              <span>{uploading ? 'Uploading…' : 'Upload & share file'}</span>
            </span>
          </label>
        </div>
      )}

      {files.length === 0 ? (
        <EmptyState
          icon="documents"
          title="No shared files yet"
          description={
            role === 'startup'
              ? 'Upload a document above to share it securely with your mentor.'
              : 'Documents shared by the startup or uploaded here will appear once added.'
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {files.map((item) => {
            const canRemove = role === 'startup' || (user?.id && item.shared_by === user.id);
            const isPreviewable = item.mime_type.startsWith('image/') || item.mime_type === 'application/pdf';
            return (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '12px 14px',
                  borderRadius: 'var(--fm-r-sm)',
                  border: '1px solid var(--fm-border)',
                  background: 'var(--fm-bg)',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Icon name="documents" size={16} />
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--fm-ink)', overflowWrap: 'anywhere' }}>
                      {item.file_name}
                    </span>
                    <Badge variant="neutral">{item.kind.replace('_', ' ')}</Badge>
                  </div>
                  <div className="fm-muted" style={{ fontSize: 12, marginTop: 3 }}>
                    {formatBytes(item.byte_size)}
                    {item.shared_by_name ? ` · Shared by ${item.shared_by_name}` : ''}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {isPreviewable && (
                    <Button
                      variant="sm"
                      disabled={busyId === item.id}
                      onClick={() => void handleOpen(item, true)}
                    >
                      Preview
                    </Button>
                  )}
                  <Button
                    variant="sm"
                    disabled={busyId === item.id}
                    onClick={() => void handleOpen(item, false)}
                  >
                    <Icon name="download" size={14} />
                    <span>Download</span>
                  </Button>
                  {canRemove && (
                    <Button
                      variant="sm"
                      disabled={busyId === item.id}
                      aria-label={`Remove ${item.file_name}`}
                      onClick={() => void handleRemove(item)}
                    >
                      <Icon name="delete" size={14} />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
