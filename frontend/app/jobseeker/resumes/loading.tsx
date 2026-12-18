import React from 'react';
import { Card, Skeleton, SkeletonCard } from '@/components/ui/index';

export function ResumesHubSkeletonContent() {
  return (
    <div className="space-y-6">
      <Card>
        <Skeleton height={36} width="100%" />
      </Card>
      <div className="fm-row" style={{ gap: 16 }}>
        <SkeletonCard lines={4} />
        <SkeletonCard lines={4} />
      </div>
    </div>
  );
}

export default function ResumesLoading() {
  return <ResumesHubSkeletonContent />;
}
