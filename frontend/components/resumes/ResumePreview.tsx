'use client';

import React, { useEffect, useState } from 'react';
import { Banner, Button, Card, Icon, Spinner } from '@/components/ui/index';
import { errorLabel } from '@/components/career-data';
import { resumesApi } from '@/lib/api/resumes';

export function ResumePreview({
  resumeId,
  template,
  revision,
  title,
}: {
  resumeId: string;
  template: string;
  revision: number;
  title: string;
}) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let createdUrl: string | null = null;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const blob = await resumesApi.renderPdf(resumeId, template, controller.signal);
        if (controller.signal.aborted) return;
        createdUrl = URL.createObjectURL(blob);
        setPdfUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return createdUrl;
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(errorLabel(err));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 500);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [resumeId, template, revision]);

  useEffect(() => {
    return () => {
      if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    };
  }, [pdfUrl]);

  const handleDownload = () => {
    if (!pdfUrl) return;
    const safeName =
      (title || 'resume')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || 'resume';
    const a = document.createElement('a');
    a.href = pdfUrl;
    a.download = `${safeName}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <Card>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div>
          <h2 className="fm-display" style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
            Live PDF Preview
          </h2>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--fm-muted)' }}>
            Rendered via RenderCV ({template})
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Button
            variant="ghost"
            className="fm-btn--sm"
            disabled={!pdfUrl || loading}
            onClick={() => {
              if (pdfUrl) window.open(pdfUrl, '_blank', 'noopener,noreferrer');
            }}
          >
            <Icon name="openElsewhere" size={14} />
            Full Screen
          </Button>
          <Button
            variant="primary"
            className="fm-btn--sm"
            disabled={!pdfUrl || loading}
            onClick={handleDownload}
          >
            <Icon name="download" size={14} />
            Download PDF
          </Button>
        </div>
      </div>

      {error ? (
        <Banner>
          <strong>Preview error:</strong> {error}
        </Banner>
      ) : loading && !pdfUrl ? (
        <div
          style={{
            height: 520,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            background: 'var(--fm-bg)',
            borderRadius: 'var(--fm-r-sm)',
            border: '1px solid var(--fm-border)',
            color: 'var(--fm-muted)',
            fontSize: 13,
          }}
        >
          <Spinner />
          Rendering PDF preview…
        </div>
      ) : pdfUrl ? (
        <div style={{ position: 'relative' }}>
          {loading && (
            <div
              style={{
                position: 'absolute',
                top: 10,
                right: 10,
                zIndex: 2,
                background: 'var(--fm-surface)',
                border: '1px solid var(--fm-border)',
                borderRadius: 999,
                padding: '4px 10px',
                fontSize: 11,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Spinner />
              Updating…
            </div>
          )}
          <iframe
            title={`PDF preview of ${title}`}
            src={`${pdfUrl}#toolbar=0`}
            style={{
              width: '100%',
              height: 640,
              border: '1px solid var(--fm-border)',
              borderRadius: 'var(--fm-r-sm)',
              background: '#ffffff',
            }}
          />
        </div>
      ) : null}
    </Card>
  );
}
