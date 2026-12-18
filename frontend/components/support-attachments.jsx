'use client';

import React, { useId, useRef } from 'react';
import { Download, FileText, Loader2, Paperclip, ShieldAlert, X } from 'lucide-react';
import { ApiError, api } from '@/lib/api/client';

export const SUPPORT_MAX_FILES_PER_MESSAGE = 5;
export const SUPPORT_MAX_FILES_PER_TICKET = 25;
export const SUPPORT_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const SUPPORT_ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.pdf', '.txt', '.csv', '.docx'];
export const SUPPORT_ACCEPT = SUPPORT_ALLOWED_EXTENSIONS.join(',');

export function formatBytes(bytes) {
  if (typeof bytes !== 'number' || Number.isNaN(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function validateSupportFile(file) {
  const name = file?.name || '';
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot).toLowerCase() : '';
  if (!SUPPORT_ALLOWED_EXTENSIONS.includes(ext)) {
    return 'Unsupported file type. Allowed: PNG, JPG, WEBP, PDF, TXT, CSV, DOCX.';
  }
  if (file.size <= 0) {
    return 'File cannot be empty.';
  }
  if (file.size > SUPPORT_MAX_FILE_BYTES) {
    return 'File exceeds the 10 MB limit.';
  }
  return null;
}

export function SupportAttachmentUploader({
  items,
  onChange,
  disabled = false,
  existingTicketCount = 0,
  uploadFn = (file, signal) => api.files.uploadPersonal('support_attachment', file, signal),
}) {
  const inputId = useId();
  const inputRef = useRef(null);
  const controllersRef = useRef(new Map());

  const remainingMessageSlots = Math.max(0, SUPPORT_MAX_FILES_PER_MESSAGE - items.length);
  const remainingTicketSlots = Math.max(0, SUPPORT_MAX_FILES_PER_TICKET - existingTicketCount - items.length);
  const canAddMore = !disabled && remainingMessageSlots > 0 && remainingTicketSlots > 0;

  const updateItem = (localId, patch) => {
    onChange((prev) => prev.map((it) => (it.localId === localId ? { ...it, ...patch } : it)));
  };

  const handleFiles = async (fileList) => {
    const selected = Array.from(fileList || []);
    if (!selected.length) return;

    const maxToTake = Math.min(remainingMessageSlots, remainingTicketSlots);
    const toProcess = selected.slice(0, maxToTake);
    const overflow = selected.length > maxToTake;

    const newEntries = toProcess.map((file) => {
      const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const validationErr = validateSupportFile(file);
      return {
        localId,
        file,
        fileName: file.name,
        byteSize: file.size,
        status: validationErr ? 'error' : 'uploading',
        fileId: null,
        error: validationErr || '',
      };
    });

    if (overflow) {
      newEntries.push({
        localId: `overflow-${Date.now()}`,
        file: null,
        fileName: 'Too many files selected',
        byteSize: 0,
        status: 'error',
        fileId: null,
        error: `Max ${SUPPORT_MAX_FILES_PER_MESSAGE} files per message and ${SUPPORT_MAX_FILES_PER_TICKET} per ticket.`,
      });
    }

    onChange((prev) => [...prev, ...newEntries.map(({ file: _f, ...rest }) => rest)]);

    for (const entry of newEntries) {
      if (!entry.file || entry.status === 'error') continue;
      const controller = new AbortController();
      controllersRef.current.set(entry.localId, controller);
      try {
        const uploaded = await uploadFn(entry.file, controller.signal);
        updateItem(entry.localId, {
          status: 'ready',
          fileId: uploaded.id,
          error: '',
        });
      } catch (err) {
        if (err?.name === 'AbortError') continue;
        const msg =
          err instanceof ApiError
            ? err.message
            : err?.message || 'Upload failed. Remove and try again.';
        updateItem(entry.localId, { status: 'error', error: msg });
      } finally {
        controllersRef.current.delete(entry.localId);
      }
    }
  };

  const removeItem = (localId) => {
    const controller = controllersRef.current.get(localId);
    if (controller) {
      controller.abort();
      controllersRef.current.delete(localId);
    }
    onChange((prev) => prev.filter((it) => it.localId !== localId));
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-[11px] font-semibold text-[#4A5568]">
          Attachments (optional · max {SUPPORT_MAX_FILES_PER_MESSAGE} files, 10 MB each)
        </label>
        <button
          type="button"
          disabled={!canAddMore}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E1D8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F1B2D] hover:bg-[#FAF8F4] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Paperclip size={13} />
          Attach files
        </button>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          accept={SUPPORT_ACCEPT}
          disabled={!canAddMore}
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
          className="sr-only"
        />
      </div>
      <p className="text-[11px] text-[#6B7280]">
        Supported: PNG, JPG, WEBP, PDF, TXT, CSV, DOCX.
      </p>

      {items.length > 0 && (
        <ul className="space-y-1.5" aria-live="polite">
          {items.map((item) => (
            <li
              key={item.localId}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                item.status === 'error'
                  ? 'border-[#F3B4AF] bg-[#FEF3F2] text-[#B42318]'
                  : 'border-[#E5E1D8] bg-white text-[#0F1B2D]'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                {item.status === 'uploading' ? (
                  <Loader2 size={13} className="shrink-0 animate-spin text-[#B8955A]" />
                ) : (
                  <FileText size={13} className="shrink-0 text-[#6B7280]" />
                )}
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {item.fileName}
                    {item.byteSize > 0 && (
                      <span className="ml-1.5 text-[11px] text-[#6B7280]">
                        ({formatBytes(item.byteSize)})
                      </span>
                    )}
                  </p>
                  {item.status === 'uploading' && (
                    <p className="text-[11px] text-[#6B7280]">Uploading & scanning…</p>
                  )}
                  {item.status === 'error' && item.error && (
                    <p role="alert" className="text-[11px] font-medium text-[#B42318]">
                      {item.error}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeItem(item.localId)}
                aria-label={`Remove ${item.fileName}`}
                className="rounded p-1 text-[#6B7280] hover:bg-[#F3EBDD] hover:text-[#0F1B2D]"
              >
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SupportAttachmentChips({
  attachments,
  onDownload,
  downloadingId,
}) {
  if (!attachments || attachments.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {attachments.map((att) => {
        const isClean = att.scan_status === 'clean';
        const busy = downloadingId === att.file_id;
        if (!isClean) {
          return (
            <span
              key={att.id || att.file_id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F3B4AF] bg-[#FEF3F2] px-2.5 py-1 text-[11px] font-medium text-[#B42318]"
              title={`Scan status: ${att.scan_status}`}
            >
              <ShieldAlert size={12} />
              <span className="max-w-[180px] truncate">{att.file_name}</span>
              <span>({att.scan_status === 'pending' ? 'Unscanned' : att.scan_status})</span>
            </span>
          );
        }
        return (
          <button
            key={att.id || att.file_id}
            type="button"
            disabled={busy}
            onClick={() => onDownload(att.file_id, att.file_name)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E1D8] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F1B2D] hover:bg-[#FAF8F4] disabled:opacity-60"
          >
            {busy ? <Loader2 size={12} className="animate-spin text-[#B8955A]" /> : <Download size={12} className="text-[#B8955A]" />}
            <span className="max-w-[180px] truncate">{att.file_name}</span>
            <span className="text-[#6B7280]">({formatBytes(att.byte_size)})</span>
          </button>
        );
      })}
    </div>
  );
}
