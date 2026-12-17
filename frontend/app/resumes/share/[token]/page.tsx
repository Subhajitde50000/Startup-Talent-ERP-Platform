'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import '@/styles/forma.css';
import { formaFontClassName } from '@/lib/fonts';
import { Banner, Button, Card, Icon, Skeleton } from '@/components/ui/index';
import { resumesApi, type PublicResumeRead } from '@/lib/api/resumes';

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
    resumesApi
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

  const c = resume?.content;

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
            <Button variant="ghost" className="fm-btn--sm" onClick={() => window.print()}>
              <Icon name="documents" size={14} />
              Print
            </Button>
          )}
        </div>

        {loading ? (
          <Card>
            <Skeleton height={28} width={240} />
            <Skeleton height={16} width={360} style={{ marginTop: 10 }} />
            <Skeleton height={240} width="100%" style={{ marginTop: 20 }} />
          </Card>
        ) : error || !resume || !c ? (
          <Banner>
            <strong>Resume unavailable:</strong> {error || 'Not found.'}
          </Banner>
        ) : (
          <Card
            style={{
              background: '#FFFFFF',
              color: '#111827',
              padding: '36px 40px',
              lineHeight: 1.5,
              fontSize: 13.5,
            }}
          >
            <header style={{ borderBottom: '2px solid #1F3D33', paddingBottom: 14, marginBottom: 18 }}>
              <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>{c.contact.full_name}</h2>
              {(c.contact.headline || resume.target_role) && (
                <div style={{ marginTop: 2, fontSize: 14, color: '#4B5563' }}>
                  {c.contact.headline || resume.target_role}
                </div>
              )}
              <div style={{ marginTop: 8, fontSize: 12, color: '#4B5563', display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>
                {[c.contact.email, c.contact.phone, c.contact.location, c.contact.linkedin, c.contact.github, c.contact.website]
                  .filter(Boolean)
                  .map((item, idx) => (
                    <span key={idx}>{String(item)}</span>
                  ))}
              </div>
            </header>

            {c.summary && (
              <section style={{ marginBottom: 18 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#1F3D33' }}>
                  Summary
                </h3>
                <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{c.summary}</p>
              </section>
            )}

            {c.experience.length > 0 && (
              <section style={{ marginBottom: 18 }}>
                <h3 style={{ margin: '0 0 8px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#1F3D33' }}>
                  Experience
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {c.experience.map((exp, i) => (
                    <div key={i}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                        <span>{exp.position} — {exp.company}</span>
                        <span style={{ fontSize: 12, fontWeight: 400, color: '#6B7280' }}>
                          {[exp.start_date, exp.end_date].filter(Boolean).join(' – ')}
                        </span>
                      </div>
                      {exp.highlights.length > 0 && (
                        <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                          {exp.highlights.map((b, bi) => (
                            <li key={bi}>{b}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {c.education.length > 0 && (
              <section style={{ marginBottom: 18 }}>
                <h3 style={{ margin: '0 0 8px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#1F3D33' }}>
                  Education
                </h3>
                {c.education.map((edu, i) => (
                  <div key={i} style={{ marginBottom: 6 }}>
                    <strong>{[edu.degree, edu.area].filter(Boolean).join(', ') || edu.institution}</strong>
                    <div style={{ fontSize: 12.5, color: '#4B5563' }}>
                      {[edu.institution, edu.end_date, edu.grade].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {c.skills.length > 0 && (
              <section>
                <h3 style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#1F3D33' }}>
                  Skills
                </h3>
                {c.skills.map((grp, i) => (
                  <div key={i}>
                    <strong>{grp.category}:</strong> {grp.items.join(', ')}
                  </div>
                ))}
              </section>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
