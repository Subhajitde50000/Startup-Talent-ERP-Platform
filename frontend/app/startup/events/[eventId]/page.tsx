'use client';

import React, { Suspense } from 'react';
import { EventDetailView } from '@/components/events/EventDetailView';
import { ToastProvider } from '@/components/ui/index';
import { StartupEventDetailSkeletonContent } from './loading';

export default function StartupEventDetailPage({
  params,
}: {
  params?: { eventId?: string };
}) {
  return (
    <ToastProvider>
      <Suspense fallback={<StartupEventDetailSkeletonContent />}>
        <EventDetailView
          role="startup"
          basePath="/startup/events"
          breadcrumbs={[
            { label: 'Startup', href: '/startup/dashboard' },
            { label: 'Ecosystem' },
            { label: 'Events', href: '/startup/events' },
          ]}
          eventId={params?.eventId}
          allowHosting={false}
        />
      </Suspense>
    </ToastProvider>
  );
}
