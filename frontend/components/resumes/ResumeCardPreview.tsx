'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Icon, Skeleton } from '@/components/ui/index';
import { errorLabel } from '@/components/career-data';
import { resumesApi } from '@/lib/api/resumes';

export function ResumeCardPreview({
  resumeId,
  template,
  title,
  openOnClick = false,
}: {
  resumeId: string;
  template: string;
  title: string;
  openOnClick?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);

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

  const canOpen = Boolean(openOnClick && pdfUrl && !loading && !error);

  const handleOpen = () => {
    if (canOpen && pdfUrl) {
      window.open(pdfUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      ref={containerRef}
      role={canOpen ? 'button' : undefined}
      tabIndex={canOpen ? 0 : undefined}
      aria-label={canOpen ? `Open ${title} PDF in new tab` : undefined}
      onClick={handleOpen}
      onKeyDown={(e) => {
        if (canOpen && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          handleOpen();
        }
      }}
      onMouseEnter={() => canOpen && setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        height: 220,
        borderRadius: 'var(--fm-r-sm)',
        border: '1px solid var(--fm-border)',
        background: 'var(--fm-bg)',
        overflow: 'hidden',
        position: 'relative',
        cursor: canOpen ? 'pointer' : 'default',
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
        <>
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
              filter: hovered ? 'blur(2.5px)' : 'blur(0px)',
              transform: hovered ? 'scale(1.02)' : 'scale(1)',
              transition:
                'filter 0.28s cubic-bezier(0.22, 1, 0.36, 1), transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
              willChange: 'filter, transform',
            }}
          />
          {canOpen && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: hovered ? 'rgba(17, 24, 39, 0.16)' : 'rgba(17, 24, 39, 0)',
                opacity: hovered ? 1 : 0,
                transition:
                  'opacity 0.28s cubic-bezier(0.22, 1, 0.36, 1), background 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
                pointerEvents: 'none',
              }}
            >
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: '50%',
                  background: 'var(--fm-surface)',
                  border: '1px solid var(--fm-border)',
                  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.14)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--fm-ink)',
                  transform: hovered ? 'scale(1)' : 'scale(0.86)',
                  transition: 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <Icon name="openElsewhere" size={20} />
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
