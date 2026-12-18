'use client';

import React, { useEffect, useState } from 'react';
import { Banner } from '@/components/ui/index';
import { resumesApi } from '@/lib/api/resumes';

const FIELD_LABELS: Record<string, string> = {
  'contact.email': 'Email address',
  'contact.phone': 'Phone number',
  'contact.location': 'Location',
  'contact.headline': 'Headline',
  summary: 'Professional summary',
  experience: 'Work experience (or projects)',
  education: 'Education',
  skills: 'Skills',
};

export function MissingFieldsBanner({
  resumeId,
  revision,
}: {
  resumeId: string;
  revision: number;
}) {
  const [fields, setFields] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    resumesApi
      .missingFields(resumeId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setFields(res.missing_fields || []);
        }
      })
      .catch(() => {
        // Non-blocking prompt
      });
    return () => controller.abort();
  }, [resumeId, revision]);

  if (fields.length === 0) return null;

  return (
    <Banner>
      <div>
        <strong>Recommended details missing:</strong>{' '}
        {fields.map((f) => FIELD_LABELS[f] || f).join(', ')}. Fill these in to improve ATS completeness.
      </div>
    </Banner>
  );
}
