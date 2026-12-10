'use client';

import React, { Suspense } from 'react';
import { InvestorDisclaimer } from '../investor-data';
import { EventsDirectoryView } from '@/components/events/EventsDirectoryView';
import { ToastProvider, useToast } from '@/components/ui/index';
import { InvestorEventsSkeletonContent } from './loading';

function InvestorEventsContent() {
  const { toast } = useToast();
  return (
    <EventsDirectoryView
      role="investor"
      basePath="/investor/events"
      breadcrumbs={[
        { label: 'Investor', href: '/investor/dashboard' },
        { label: 'Deal flow' },
        { label: 'Events' },
      ]}
      title="Investor events & demo days"
      subtitle="Connect directly with curated founder cohorts and co-investors at exclusive showcases."
      allowHosting
      footer={<InvestorDisclaimer onLearnMore={() => toast({ title: 'Platform disclaimer opened.' })} />}
    />
  );
}

export default function InvestorEventsPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<InvestorEventsSkeletonContent />}>
        <InvestorEventsContent />
      </Suspense>
    </ToastProvider>
  );
}
