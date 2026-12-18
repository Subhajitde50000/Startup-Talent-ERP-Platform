import React from 'react';
import { Card, Skeleton } from '@/components/ui/index';

export function ResumeEditorPageSkeleton() {
  return (
    <div className="space-y-6">
      <Card>
        <Skeleton height={32} width={280} />
        <Skeleton height={16} width={420} style={{ marginTop: 10 }} />
      </Card>
      <div className="fm-row" style={{ gap: 16 }}>
        <Card style={{ flex: '1.2 1 460px' }}>
          <Skeleton height={360} width="100%" />
        </Card>
        <Card style={{ flex: '1 1 420px' }}>
          <Skeleton height={520} width="100%" />
        </Card>
      </div>
    </div>
  );
}

export default function EditResumeLoading() {
  return <ResumeEditorPageSkeleton />;
}
