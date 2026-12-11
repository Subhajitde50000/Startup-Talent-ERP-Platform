'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  api,
  ApiError,
  FILE_ACCEPT,
  type FileRead,
  type MentorshipFileRead,
} from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import {
  Badge,
  Banner,
  Button,
  Drawer,
  EmptyState,
  Icon,
  Modal,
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
  const [pickerOpen, setPickerOpen] = useState(false);
  const [orgFiles, setOrgFiles] = useState<FileRead[]>([]);
  const [fileLocations, setFileLocations] = useState<Record<string, { folderName: string; docName?: string }>>({});
  const [orgLoading, setOrgLoading] = useState(false);
  const [orgError, setOrgError] = useState('');
  const [previewFile, setPreviewFile] = useState<{ name: string; mimeType: string; url: string } | null>(null);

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

  const openDataRoomPicker = async () => {
    if (!startupOrgId) return;
    setPickerOpen(true);
    setOrgLoading(true);
    setOrgError('');
    try {
      const [filesRes, foldersRes, docsRes] = await Promise.allSettled([
        api.files.listOrganization(startupOrgId, { limit: 100 }),
        api.dataRooms.folders(startupOrgId, { limit: 100 }),
        api.dataRooms.documents(startupOrgId, { limit: 100 }),
      ]);
      if (filesRes.status !== 'fulfilled') {
        throw filesRes.reason;
      }
      setOrgFiles(
        filesRes.value.items.filter((f) => f.upload_status === 'ready' && f.scan_status === 'clean')
      );
      const folderMap = new Map<string, string>();
      if (foldersRes.status === 'fulfilled') {
        for (const folder of foldersRes.value.items) {
          folderMap.set(folder.id, folder.name);
        }
      }
      const locMap: Record<string, { folderName: string; docName?: string }> = {};
      if (docsRes.status === 'fulfilled') {
        for (const doc of docsRes.value.items) {
          const folderName = folderMap.get(doc.folder_id) || 'Data Room';
          locMap[doc.file_id] = { folderName, docName: doc.name };
        }
      }
      setFileLocations(locMap);
    } catch (err: unknown) {
      setOrgError(err instanceof ApiError ? err.message : 'Could not load Data Room / organization files.');
    } finally {
      setOrgLoading(false);
    }
  };

  const handlePreviewOrgFile = async (file: FileRead, displayName?: string) => {
    setBusyId(file.id);
    try {
      const res = await api.files.download(file.id, 'original', undefined, true);
      setPreviewFile({
        name: displayName || file.file_name,
        mimeType: file.mime_type,
        url: res.url,
      });
    } catch (err: unknown) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not preview file.',
        variant: 'warn',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleShareExisting = async (file: FileRead) => {
    setBusyId(file.id);
    try {
      const shared = await api.mentorshipFiles.share(mentorshipId, file.id);
      setFiles((prev) => [shared, ...prev.filter((f) => f.id !== shared.id)]);
      toast({ title: `Shared "${shared.file_name}".` });
    } catch (err: unknown) {
      toast({
        title: err instanceof ApiError ? err.message : 'Could not share file.',
        variant: 'warn',
      });
    } finally {
      setBusyId(null);
    }
  };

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
      if (inline) {
        setPreviewFile({
          name: item.file_name,
          mimeType: item.mime_type,
          url: res.url,
        });
      } else {
        const a = document.createElement('a');
        a.href = res.url;
        a.download = item.file_name;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {role === 'startup' && startupOrgId && (
              <Button variant="light" onClick={() => void openDataRoomPicker()} disabled={uploading}>
                <Icon name="documents" size={14} />
                <span>Share from Data Room</span>
              </Button>
            )}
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

      <Drawer
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        title="Share from Data Room & Org Files"
        description="Select an existing verified file to share with your mentor without re-uploading."
        footer={
          <Button variant="ghost" onClick={() => setPickerOpen(false)}>
            Done
          </Button>
        }
      >
        {orgLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SkeletonRow />
            <SkeletonRow />
          </div>
        ) : orgError ? (
          <Banner
            action={
              <Button variant="sm" onClick={() => void openDataRoomPicker()}>
                Retry
              </Button>
            }
          >
            {orgError}
          </Banner>
        ) : orgFiles.length === 0 ? (
          <EmptyState
            icon="documents"
            title="No organization files yet"
            description="Upload files in your Data Room or use Upload & share file directly."
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {orgFiles.map((f) => {
              const alreadyShared = files.some((s) => s.file_id === f.id);
              const loc = fileLocations[f.id];
              return (
                <div
                  key={f.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 'var(--fm-r-sm)',
                    border: '1px solid var(--fm-border)',
                    background: 'var(--fm-bg)',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <button
                      type="button"
                      onClick={() => void handlePreviewOrgFile(f, loc?.docName)}
                      disabled={busyId === f.id}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                        fontSize: 13,
                        fontWeight: 700,
                        color: 'var(--fm-ink)',
                        textDecoration: 'underline',
                        textUnderlineOffset: 2,
                        overflowWrap: 'anywhere',
                      }}
                      title="Click to preview file"
                    >
                      {loc?.docName || f.file_name}
                    </button>
                    <div className="fm-muted" style={{ fontSize: 12, marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      <Badge variant={loc ? 'soft' : 'neutral'}>
                        {loc ? `Data Room · ${loc.folderName}` : 'Org Files'}
                      </Badge>
                      <span>{f.kind.replace('_', ' ')} · {formatBytes(f.byte_size)}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <Button
                      variant="sm"
                      disabled={busyId === f.id}
                      onClick={() => void handlePreviewOrgFile(f, loc?.docName)}
                    >
                      Preview
                    </Button>
                    {alreadyShared ? (
                      <Badge variant="soft">Shared</Badge>
                    ) : (
                      <Button
                        variant="primary"
                        disabled={busyId === f.id}
                        onClick={() => void handleShareExisting(f)}
                      >
                        {busyId === f.id ? 'Sharing…' : 'Share'}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Drawer>

      <Modal
        open={Boolean(previewFile)}
        onOpenChange={(open) => {
          if (!open) setPreviewFile(null);
        }}
        title={previewFile?.name ?? 'File Preview'}
        footer={
          previewFile ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 8 }}>
              <a
                href={previewFile.url}
                target="_blank"
                rel="noopener noreferrer"
                className="fm-btn fm-btn--light fm-btn--sm"
              >
                Open in new tab
              </a>
              <Button variant="ghost" onClick={() => setPreviewFile(null)}>
                Close
              </Button>
            </div>
          ) : null
        }
      >
        {previewFile && (
          previewFile.mimeType.startsWith('image/') ? (
            <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--fm-border)', background: 'var(--fm-bg)' }}>
              <img
                src={previewFile.url}
                alt={previewFile.name}
                style={{ width: '100%', maxHeight: '65vh', objectFit: 'contain', display: 'block' }}
              />
            </div>
          ) : previewFile.mimeType === 'application/pdf' ? (
            <iframe
              src={previewFile.url}
              title={previewFile.name}
              style={{ width: '100%', height: '65vh', border: '1px solid var(--fm-border)', borderRadius: 12 }}
            />
          ) : (
            <div style={{ padding: '16px 0', fontSize: 13, color: 'var(--fm-muted)' }}>
              Inline preview is not available for this file type ({previewFile.mimeType}). Use{' '}
              <strong>Open in new tab</strong> below to download or view it.
            </div>
          )
        )}
      </Modal>
    </div>
  );
}
