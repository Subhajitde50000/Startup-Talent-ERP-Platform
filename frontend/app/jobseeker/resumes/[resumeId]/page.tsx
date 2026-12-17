'use client';

import React, { Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AppShell, Banner, Button, Icon, ToastProvider } from '@/components/ui/index';
import { errorLabel, useCareerResource } from '@/components/career-data';
import { resumesApi } from '@/lib/api/resumes';
import { ResumeEditor } from '@/components/resumes/ResumeEditor';
import { ResumeEditorPageSkeleton } from './loading';

function EditResumeContent() {
  const params = useParams();
  const resumeId = String(params?.resumeId || '');

  const resume = useCareerResource(`resume:${resumeId}`, (signal) =>
    resumesApi.get(resumeId, signal)
  );
  const templates = useCareerResource('resumes:templates', (signal) =>
    resumesApi.templates(signal)
  );

  if (resume.loading || templates.loading) {
    return <ResumeEditorPageSkeleton />;
  }

  if (resume.error || !resume.data) {
    return (
      <div className="space-y-4">
        <Banner
          action={
            <Button variant="ghost" className="fm-btn--sm" onClick={resume.reload}>
              Retry
            </Button>
          }
        >
          <strong>Could not load resume:</strong> {errorLabel(resume.error)}
        </Banner>
        <Link href="/jobseeker/resumes" className="fm-btn fm-btn--ghost">
          Back to Resumes
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Link href="/jobseeker/resumes" className="fm-btn fm-btn--ghost fm-btn--sm">
        <Icon name="chevronRight" size={14} className="rotate-180" />
        Back to Resumes
      </Link>
      <ResumeEditor
        initialResume={resume.data}
        templates={templates.data?.items || []}
      />
    </div>
  );
}

export default function EditResumePage() {
  return (
    <ToastProvider>
      <AppShell role="jobseeker">
        <Suspense fallback={<ResumeEditorPageSkeleton />}>
          <EditResumeContent />
        </Suspense>
      </AppShell>
    </ToastProvider>
  );
}
