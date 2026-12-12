'use client';

import React, { Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { AppShell, Banner, Button, ToastProvider } from '@/components/ui/index';
import { api, errorLabel, useCareerResource } from '@/components/career-data';
import { ResumeForm } from '@/components/resume-form';
import { ResumeEditorSkeletonContent } from '../new/loading';

function EditResumeContent() {
  const params = useParams();
  const resumeId = String(params?.resumeId || '');

  const resume = useCareerResource(
    `resume:${resumeId}`,
    (signal) => api.resumes.get(resumeId, signal)
  );

  if (resume.loading) {
    return <ResumeEditorSkeletonContent />;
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
    <ResumeForm
      mode="edit"
      initialData={resume.data}
      source={resume.data.source || 'manual'}
    />
  );
}

export default function EditResumePage() {
  return (
    <ToastProvider>
      <AppShell role="jobseeker">
        <Suspense fallback={<ResumeEditorSkeletonContent />}>
          <EditResumeContent />
        </Suspense>
      </AppShell>
    </ToastProvider>
  );
}
