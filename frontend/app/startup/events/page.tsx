'use client';

import React, { Suspense } from 'react';
import { EventsDirectoryView } from '@/components/events/EventsDirectoryView';
import { ToastProvider } from '@/components/ui/index';
import { StartupEventsSkeletonContent } from './loading';

export default function StartupEventsPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<StartupEventsSkeletonContent />}>
        <EventsDirectoryView
          role="startup"
          basePath="/startup/events"
          breadcrumbs={[
            { label: 'Startup', href: '/startup/dashboard' },
            { label: 'Ecosystem' },
            { label: 'Events' },
          ]}
          title="Demo days & ecosystem events"
          subtitle="Discover investor showcases, pitch events, and mentor roundtables open to startups."
          allowHosting={false}
        />
      </Suspense>
    </ToastProvider>
  );
}
