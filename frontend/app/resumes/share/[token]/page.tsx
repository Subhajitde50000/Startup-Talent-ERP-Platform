'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import '@/styles/forma.css';
import { formaFontClassName } from '@/lib/fonts';
import { Banner, Button, Card, Icon, Skeleton } from '@/components/ui/index';
import { api, type PublicResumeRead } from '@/lib/api/client';
import { ResumeDocumentSheet } from '@/components/resume-pdf-preview-modal';
import { downloadResumePdf } from '@/lib/resume-pdf';

export default function SharedResumePage() {
  const params = useParams();
  const token = String(params?.token || '');
  const [resume, setResume] = useState<PublicResumeRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api.resumes
      .getPublic(token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResume(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'This shared resume is unavailable.');
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [token]);

  return (
    <div
      className={`fm-app ${formaFontClassName}`}
      style={{
        minHeight: '100vh',
        background: 'var(--fm-bg)',
        padding: '24px 16px 48px',
      }}
    >
      <div style={{ maxWidth: 840, margin: '0 auto' }} className="space-y-4">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <Link href="/" className="fm-link" style={{ fontSize: 13 }}>
              Forma
            </Link>
            <h1 className="fm-display" style={{ margin: '4px 0 0', fontSize: 22, fontWeight: 700 }}>
              {resume?.title || 'Shared Resume'}
            </h1>
          </div>

          {resume && (
            <div style={{ display: 'flex', gap: 8 }}>
              <Button
                variant="ghost"
                className="fm-btn--sm"
                onClick={() => window.print()}
              >
                <Icon name="documents" size={14} />
                Print
              </Button>
              <Button
                variant="primary"
                className="fm-btn--sm"
                onClick={() => downloadResumePdf(resume)}
              >
                <Icon name="download" size={14} />
                Download
              </Button>
            </div>
          )}
        </div>

        {loading ? (
          <Card>
            <Skeleton height={28} width={240} />
            <Skeleton height={16} width={360} style={{ marginTop: 10 }} />
            <Skeleton height={240} width="100%" style={{ marginTop: 20 }} />
          </Card>
        ) : error || !resume ? (
          <Banner>
            <strong>Resume unavailable:</strong> {error || 'Not found.'}
          </Banner>
        ) : (
          <ResumeDocumentSheet resume={resume} />
        )}
      </div>
    </div>
  );
}
