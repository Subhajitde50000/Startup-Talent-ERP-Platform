'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Badge,
  Banner,
  Button,
  Icon,
  Modal,
  Spinner,
  useToast,
} from '@/components/ui/index';
import { errorLabel } from '@/components/career-data';
import { api } from '@/lib/api/client';
import {
  resumeDocumentsApi,
  type ResumeDocumentItem,
} from '@/lib/api/resume-documents';

const MAX_BYTES = 10 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CombinedDocumentsModal({
  open,
  onOpenChange,
  resumeId,
  title,
  documents,
  onDocumentsChange,
  onDownload,
  downloading,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  resumeId: string;
  title: string;
  documents: ResumeDocumentItem[];
  onDocumentsChange: (next: ResumeDocumentItem[]) => void;
  onDownload: () => void;
  downloading: boolean;
}) {
  const { toast } = useToast();
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<ResumeDocumentItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [previewRevision, setPreviewRevision] = useState(0);

  useEffect(() => {
    if (!open || documents.length === 0) {
      setPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    const controller = new AbortController();
    let createdUrl: string | null = null;
    setPdfLoading(true);
    setPdfError(null);
    resumeDocumentsApi
      .downloadCombinedPdf(resumeId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        createdUrl = URL.createObjectURL(blob);
        setPdfUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return createdUrl;
        });
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setPdfError(errorLabel(err));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPdfLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [open, resumeId, documents.length, previewRevision]);

  useEffect(() => {
    return () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    };
  }, [pdfUrl]);

  const groupPeers = (doc: ResumeDocumentItem) =>
    documents.filter(
      (d) => d.section === doc.section && (doc.section === 'skills' || d.entry_id === doc.entry_id)
    );

  const handleMove = async (doc: ResumeDocumentItem, direction: -1 | 1) => {
    const peers = groupPeers(doc);
    const idx = peers.findIndex((d) => d.id === doc.id);
    const target = idx + direction;
    if (idx === -1 || target < 0 || target >= peers.length) return;
    const reordered = [...peers];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(target, 0, moved);

    setBusyId(doc.id);
    setError(null);
    try {
      const updated = await resumeDocumentsApi.reorder(resumeId, {
        section: doc.section,
        entry_id: doc.section === 'skills' ? null : doc.entry_id ?? null,
        document_ids: reordered.map((d) => d.id),
      });
      onDocumentsChange(updated.items);
      setPreviewRevision((r) => r + 1);
    } catch (err) {
      setError(errorLabel(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleReplaceFile = async (file: File | undefined) => {
    if (!file || !replaceTarget) return;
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
    setBusyId(replaceTarget.id);
    try {
      await resumeDocumentsApi.replace(resumeId, replaceTarget.id, { file });
      const updated = await resumeDocumentsApi.list(resumeId);
      onDocumentsChange(updated.items);
      setPreviewRevision((r) => r + 1);
      toast({ title: 'Document replaced.' });
    } catch (err) {
      setError(errorLabel(err));
    } finally {
      setBusyId(null);
      setReplaceTarget(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const handleViewSingle = async (doc: ResumeDocumentItem) => {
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

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={`Combined Documents (${documents.length}/50)`}
      description={`Preview, replace, or rearrange supporting documents for "${title}".`}
      className="!max-w-[960px]"
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 10 }}>
          <Button variant="ghost" className="fm-btn--sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            variant="primary"
            className="fm-btn--sm"
            loading={downloading}
            disabled={documents.length === 0 || downloading}
            onClick={onDownload}
          >
            <Icon name="download" size={14} />
            Download Combined PDF
          </Button>
        </div>
      }
    >
      <input
        ref={replaceInputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        style={{ display: 'none' }}
        onChange={(e) => void handleReplaceFile(e.target.files?.[0])}
      />

      {error && (
        <div style={{ marginBottom: 12 }}>
          <Banner>{error}</Banner>
        </div>
      )}

      <div className="fm-row" style={{ gap: 16, alignItems: 'flex-start' }}>
        {/* Left: Rearrange & Replace list */}
        <div style={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 460, overflowY: 'auto' }}>
          {documents.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>
              No supporting documents attached yet.
            </p>
          ) : (
            documents.map((doc) => {
              const peers = groupPeers(doc);
              const idx = peers.findIndex((d) => d.id === doc.id);
              return (
                <div
                  key={doc.id}
                  style={{
                    padding: 10,
                    borderRadius: 'var(--fm-r-sm)',
                    border: '1px solid var(--fm-border)',
                    background: 'var(--fm-bg)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <Badge variant="soft">{doc.section}</Badge>
                      <span className="truncate" style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--fm-ink)' }}>
                        {doc.label || doc.file_name}
                      </span>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--fm-muted)', flexShrink: 0 }}>
                      {formatBytes(doc.byte_size)}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <Button
                      type="button"
                      variant="ghost"
                      className="fm-btn--sm"
                      disabled={idx <= 0 || busyId === doc.id}
                      onClick={() => void handleMove(doc, -1)}
                    >
                      ↑ Up
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="fm-btn--sm"
                      disabled={idx === -1 || idx >= peers.length - 1 || busyId === doc.id}
                      onClick={() => void handleMove(doc, 1)}
                    >
                      ↓ Down
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="fm-btn--sm"
                      loading={busyId === doc.id}
                      onClick={() => void handleViewSingle(doc)}
                    >
                      <Icon name="openElsewhere" size={13} />
                      View
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="fm-btn--sm"
                      disabled={busyId === doc.id}
                      onClick={() => {
                        setReplaceTarget(doc);
                        replaceInputRef.current?.click();
                      }}
                    >
                      <Icon name="upload" size={13} />
                      Replace
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Combined PDF Preview */}
        <div style={{ flex: '1.2 1 400px', minWidth: 0 }}>
          {pdfError ? (
            <Banner>{pdfError}</Banner>
          ) : pdfLoading && !pdfUrl ? (
            <div
              style={{
                height: 460,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                borderRadius: 'var(--fm-r-sm)',
                border: '1px solid var(--fm-border)',
                background: 'var(--fm-bg)',
                fontSize: 13,
                color: 'var(--fm-muted)',
              }}
            >
              <Spinner />
              Building combined PDF preview…
            </div>
          ) : pdfUrl ? (
            <iframe
              title={`Combined documents PDF for ${title}`}
              src={`${pdfUrl}#toolbar=0`}
              style={{
                width: '100%',
                height: 460,
                border: '1px solid var(--fm-border)',
                borderRadius: 'var(--fm-r-sm)',
                background: '#ffffff',
              }}
            />
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
