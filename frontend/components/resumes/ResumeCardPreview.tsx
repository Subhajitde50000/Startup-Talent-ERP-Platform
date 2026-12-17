'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Skeleton } from '@/components/ui/index';
import { errorLabel } from '@/components/career-data';
import { resumesApi } from '@/lib/api/resumes';

export function ResumeCardPreview({
  resumeId,
  template,
  title,
}: {
  resumeId: string;
  template: string;
  title: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || visible) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setLoading(true);
    setError(null);
    resumesApi
      .renderPdf(resumeId, template, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setPdfUrl(objectUrl);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(errorLabel(err));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [visible, resumeId, template]);

  return (
    <div
      ref={containerRef}
      style={{
        height: 220,
        borderRadius: 'var(--fm-r-sm)',
        border: '1px solid var(--fm-border)',
        background: 'var(--fm-bg)',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {!visible || (loading && !pdfUrl) ? (
        <Skeleton width="100%" height="100%" radius={0} />
      ) : error ? (
        <div
          style={{
            height: '100%',
            padding: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            fontSize: 12,
            color: 'var(--fm-muted)',
          }}
        >
          Preview unavailable: {error}
        </div>
      ) : pdfUrl ? (
        <iframe
          title={`Preview of ${title}`}
          loading="lazy"
          src={`${pdfUrl}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
          style={{
            width: '100%',
            height: '100%',
            border: 0,
            background: '#ffffff',
            pointerEvents: 'none',
          }}
        />
      ) : null}
    </div>
  );
}
