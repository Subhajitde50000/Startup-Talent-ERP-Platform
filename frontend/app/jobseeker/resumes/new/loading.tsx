import React from 'react';
import { Card, Skeleton } from '@/components/ui/index';

export function ResumeEditorSkeletonContent() {
  return (
    <div className="space-y-6">
      <Card>
        <Skeleton height={32} width={260} />
        <Skeleton height={16} width={420} style={{ marginTop: 10 }} />
      </Card>
      <Card>
        <Skeleton height={240} width="100%" />
      </Card>
    </div>
  );
}

export default function NewResumeLoading() {
  return <ResumeEditorSkeletonContent />;
}
