'use client';

import React from 'react';
import { AppShell } from '@/components/ui/index';
import { ResumeEditorSkeletonContent } from '../new/loading';

export default function EditResumeLoading() {
  return (
    <AppShell role="jobseeker">
      <ResumeEditorSkeletonContent />
    </AppShell>
  );
}
