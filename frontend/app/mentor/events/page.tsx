'use client';

import React, { Suspense } from 'react';
import { EventsDirectoryView } from '@/components/events/EventsDirectoryView';
import { ToastProvider } from '@/components/ui/index';
import { MentorEventsSkeletonContent } from './loading';

export default function MentorEventsPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<MentorEventsSkeletonContent />}>
        <EventsDirectoryView
          role="mentor"
          basePath="/mentor/events"
          breadcrumbs={[
            { label: 'Mentor', href: '/mentor/dashboard' },
            { label: 'Ecosystem' },
            { label: 'Events' },
          ]}
          title="Mentor events & showcases"
          subtitle="Host roundtables, office hours, and founder showcases, or RSVP to upcoming sessions."
          allowHosting
        />
      </Suspense>
    </ToastProvider>
  );
}
