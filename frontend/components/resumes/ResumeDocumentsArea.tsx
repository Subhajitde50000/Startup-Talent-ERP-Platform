'use client';

import React, { useRef, useState } from 'react';
import {
  Badge,
  Banner,
  Button,
  Icon,
  Modal,
  ProgressBar,
  SkeletonRow,
  useToast,
} from '@/components/ui/index';
import { errorLabel } from '@/components/career-data';
import { api } from '@/lib/api/client';
import {
  resumeDocumentsApi,
  type ResumeDocumentItem,
  type ResumeDocumentSection,
} from '@/lib/api/resume-documents';

const MAX_BYTES = 10 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ResumeDocumentsArea({
  resumeId,
  section,
  entryId,
  saved,
  documents,
  loading = false,
  onDocumentsChange,
}: {
  resumeId: string;
  section: ResumeDocumentSection;
  entryId?: string | null;
  saved: boolean;
  documents: ResumeDocumentItem[];
  loading?: boolean;
  onDocumentsChange: (nextAll: ResumeDocumentItem[]) => void;
}) {
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ResumeDocumentItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file || uploading) return;
    setError(null);

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (!['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) {
      setError('Only PDF, JPG, and PNG files are allowed.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('File exceeds the 10 MB limit.');
      return;
    }
    if (documents.length >= 10) {
      setError('Maximum 10 supporting documents per entry.');
      return;
    }

    setUploading(true);
    setProgress(5);
    try {
      await resumeDocumentsApi.upload(resumeId, {
        section,
        entryId: section === 'skills' ? null : entryId,
        file,
        onProgress: setProgress,
      });
      const updated = await resumeDocumentsApi.list(resumeId);
      onDocumentsChange(updated.items);
      toast({ title: 'Supporting document uploaded.' });
    } catch (err) {
      setError(errorLabel(err));
    } finally {
      setUploading(false);
      setProgress(0);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handlePreview = async (doc: ResumeDocumentItem) => {
    setBusyId(doc.id);
    setError(null);
    try {
      const link = await api.files.download(doc.file_id);
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(errorLabel(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= documents.length) return;
    const reordered = [...documents];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setBusyId(moved.id);
    setError(null);
    try {
      const updated = await resumeDocumentsApi.reorder(resumeId, {
        section,
        entry_id: section === 'skills' ? null : entryId ?? null,
        document_ids: reordered.map((d) => d.id),
      });
      onDocumentsChange(updated.items);
    } catch (err) {
      setError(errorLabel(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await resumeDocumentsApi.remove(resumeId, deleteTarget.id);
      const updated = await resumeDocumentsApi.list(resumeId);
      onDocumentsChange(updated.items);
      setDeleteTarget(null);
      toast({ title: 'Document removed.' });
    } catch (err) {
      setError(errorLabel(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      style={{
        marginTop: 8,
        padding: 10,
        borderRadius: 'var(--fm-r-sm)',
        border: '1px dashed var(--fm-border)',
        background: dragging ? 'var(--fm-green-soft)' : 'var(--fm-surface)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
      onDragOver={(e) => {
        if (!saved || uploading) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (!saved || uploading) return;
        void handleFile(e.dataTransfer.files?.[0]);
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fm-ink)' }}>
            Supporting documents ({documents.length}/10)
          </div>
          <div style={{ fontSize: 11, color: 'var(--fm-muted)' }}>
            PDF, JPG, PNG · max 10 MB
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          style={{ display: 'none' }}
          disabled={!saved || uploading}
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="ghost"
          className="fm-btn--sm"
          loading={uploading}
          disabled={!saved || uploading || documents.length >= 10}
          onClick={() => inputRef.current?.click()}
        >
          <Icon name="upload" size={14} />
          Upload
        </Button>
      </div>

      {!saved && (
        <p style={{ margin: 0, fontSize: 11.5, color: 'var(--fm-muted)' }}>
          Save this resume first to attach supporting documents to this new entry.
        </p>
      )}

      {uploading && (
        <div className="space-y-1">
          <ProgressBar value={progress} label="Uploading document" />
        </div>
      )}

      {error && <Banner>{error}</Banner>}

      {loading ? (
        <SkeletonRow />
      ) : documents.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {documents.map((doc, idx) => (
            <div
              key={doc.id}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '6px 8px',
                borderRadius: 'var(--fm-r-sm)',
                border: '1px solid var(--fm-border)',
                background: 'var(--fm-bg)',
                fontSize: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                <Badge variant="neutral">
                  {doc.mime_type === 'application/pdf' ? 'PDF' : 'IMG'}
                </Badge>
                <span className="truncate" style={{ fontWeight: 600, color: 'var(--fm-ink)' }}>
                  {doc.label || doc.file_name}
                </span>
                <span style={{ color: 'var(--fm-muted)', flexShrink: 0 }}>
                  {formatBytes(doc.byte_size)}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <Button
                  type="button"
                  variant="ghost"
                  className="fm-btn--sm"
                  disabled={idx === 0 || busyId === doc.id}
                  onClick={() => void handleMove(idx, -1)}
                  aria-label={`Move ${doc.file_name} up`}
                >
                  ↑
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="fm-btn--sm"
                  disabled={idx === documents.length - 1 || busyId === doc.id}
                  onClick={() => void handleMove(idx, 1)}
                  aria-label={`Move ${doc.file_name} down`}
                >
                  ↓
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="fm-btn--sm"
                  loading={busyId === doc.id}
                  onClick={() => void handlePreview(doc)}
                >
                  <Icon name="openElsewhere" size={13} />
                  View
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="fm-btn--sm"
                  disabled={busyId === doc.id}
                  onClick={() => setDeleteTarget(doc)}
                  aria-label={`Remove ${doc.file_name}`}
                >
                  <Icon name="delete" size={13} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <Modal
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Remove document"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.label || deleteTarget.file_name}" from this resume?`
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
              Remove
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>
          It will no longer be included in the combined documents PDF.
        </p>
      </Modal>
    </div>
  );
}
