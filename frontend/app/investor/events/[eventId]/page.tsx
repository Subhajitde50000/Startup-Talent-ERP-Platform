'use client';

import React, { Suspense } from 'react';
import { InvestorDisclaimer } from '../../investor-data';
import { EventDetailView } from '@/components/events/EventDetailView';
import { ToastProvider, useToast } from '@/components/ui/index';
import { InvestorEventDetailSkeletonContent } from './loading';

function InvestorEventDetailContent({ eventId }: { eventId?: string }) {
  const { toast } = useToast();
  return (
    <EventDetailView
      role="investor"
      basePath="/investor/events"
      breadcrumbs={[
        { label: 'Investor', href: '/investor/dashboard' },
        { label: 'Deal flow' },
        { label: 'Events', href: '/investor/events' },
      ]}
      eventId={eventId}
      allowHosting
      footer={<InvestorDisclaimer onLearnMore={() => toast({ title: 'Platform disclaimer opened.' })} />}
    />
  );
}

export default function InvestorEventDetailPage({
  params,
}: {
  params?: { eventId?: string };
}) {
  return (
    <ToastProvider>
      <Suspense fallback={<InvestorEventDetailSkeletonContent />}>
        <InvestorEventDetailContent eventId={params?.eventId} />
      </Suspense>
    </ToastProvider>
  );
}
