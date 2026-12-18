'use client';

import React from 'react';
import { Badge, Icon } from '@/components/ui/index';
import type { TemplateInfo } from '@/lib/api/resumes';
import { ResumeCardPreview } from '@/components/resumes/ResumeCardPreview';

function TemplateWireframe({ name }: { name: string }) {
  const sections =
    name === 'india_fresher'
      ? ['Education', 'Projects', 'Skills', 'Experience']
      : name === 'india_corporate'
        ? ['Summary', 'Experience', 'Skills', 'Education']
        : ['Summary', 'Experience', 'Education', 'Skills'];

  return (
    <div
      aria-hidden="true"
      style={{
        height: 140,
        borderRadius: 'var(--fm-r-sm)',
        border: '1px solid var(--fm-border)',
        background: '#ffffff',
        padding: 10,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          borderBottom: '1.5px solid #1F3D33',
          paddingBottom: 4,
          textAlign: name === 'classic' ? 'center' : 'left',
        }}
      >
        <div style={{ height: 7, width: '48%', margin: name === 'classic' ? '0 auto' : 0, borderRadius: 2, background: '#111827' }} />
        <div style={{ height: 4, width: '68%', margin: name === 'classic' ? '3px auto 0' : '3px 0 0', borderRadius: 2, background: '#9CA3AF' }} />
      </div>
      {sections.map((sec) => (
        <div key={sec} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ fontSize: 7, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#1F3D33' }}>
            {sec}
          </div>
          <div style={{ height: 3, width: '92%', borderRadius: 2, background: '#E5E7EB' }} />
          <div style={{ height: 3, width: '74%', borderRadius: 2, background: '#F3F4F6' }} />
        </div>
      ))}
    </div>
  );
}

export function TemplatePicker({
  templates,
  value,
  onChange,
  disabled = false,
  previewResumeId,
}: {
  templates: TemplateInfo[];
  value: string;
  onChange: (templateName: string) => void;
  disabled?: boolean;
  previewResumeId?: string;
}) {
  if (templates.length === 0) {
    return (
      <p style={{ margin: 0, fontSize: 13, color: 'var(--fm-muted)' }}>
        No templates available.
      </p>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Resume template"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
        gap: 10,
      }}
    >
      {templates.map((tpl) => {
        const selected = tpl.name === value;
        return (
          <button
            key={tpl.name}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(tpl.name)}
            style={{
              textAlign: 'left',
              padding: 12,
              borderRadius: 'var(--fm-r-sm)',
              border: `1.5px solid ${selected ? 'var(--fm-green)' : 'var(--fm-border)'}`,
              background: selected ? 'var(--fm-green-soft)' : 'var(--fm-surface)',
              cursor: disabled ? 'not-allowed' : 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ width: '100%' }}>
              {previewResumeId ? (
                <ResumeCardPreview
                  resumeId={previewResumeId}
                  template={tpl.name}
                  title={tpl.display_name}
                />
              ) : (
                <TemplateWireframe name={tpl.name} />
              )}
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--fm-ink)' }}>
                {tpl.display_name}
              </span>
              {selected && <Icon name="done" size={14} />}
            </div>
            <p
              style={{
                margin: 0,
                fontSize: 12,
                color: 'var(--fm-muted)',
                lineHeight: 1.4,
              }}
            >
              {tpl.description}
            </p>
            
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
              <Badge variant="neutral">{tpl.page_size.toUpperCase()}</Badge>
              <Badge variant={tpl.region === 'india' ? 'soft' : 'neutral'}>
                {tpl.region === 'india' ? 'India' : 'Global'}
              </Badge>
              {tpl.ats_safe && <Badge variant="soft">ATS-safe</Badge>}
            </div>
          </button>
        );
      })}
    </div>
  );
}
