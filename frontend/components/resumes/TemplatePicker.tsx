'use client';

import React from 'react';
import { Badge, Icon } from '@/components/ui/index';
import type { TemplateInfo } from '@/lib/api/resumes';

export function TemplatePicker({
  templates,
  value,
  onChange,
  disabled = false,
}: {
  templates: TemplateInfo[];
  value: string;
  onChange: (templateName: string) => void;
  disabled?: boolean;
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
