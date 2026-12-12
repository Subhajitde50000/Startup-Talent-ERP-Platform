'use client';

import React, { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { EventDetailView } from '@/components/events/EventDetailView';
import { ToastProvider } from '@/components/ui/index';
import { MentorEventDetailSkeletonContent } from './loading';

function MentorEventDetailContent({ eventId }: { eventId?: string }) {
  const routeParams = useParams<{ eventId?: string }>();
  const resolvedId = eventId ?? (typeof routeParams?.eventId === 'string' ? routeParams.eventId : undefined);
  return (
    <EventDetailView
      role="mentor"
      basePath="/mentor/events"
      breadcrumbs={[
        { label: 'Mentor', href: '/mentor/dashboard' },
        { label: 'Ecosystem' },
        { label: 'Events', href: '/mentor/events' },
      ]}
      eventId={resolvedId}
      allowHosting
    />
  );
}

export default function MentorEventDetailPage({
  params,
}: {
  params?: { eventId?: string };
}) {
  return (
    <ToastProvider>
      <Suspense fallback={<MentorEventDetailSkeletonContent />}>
        <MentorEventDetailContent eventId={params?.eventId} />
      </Suspense>
    </ToastProvider>
  );
}
