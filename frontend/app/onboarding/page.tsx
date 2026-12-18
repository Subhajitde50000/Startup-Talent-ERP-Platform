'use client';

import React, { Suspense } from 'react';
import { Spinner } from '@/components/ui/index';
import { primaryRole, useAuth } from '@/lib/auth-context';
import OnboardingShell from './components/OnboardingShell';
import StartupOnboarding from './flows/StartupOnboarding';
import MentorOnboarding from './flows/MentorOnboarding';
import InvestorOnboarding from './flows/InvestorOnboarding';
import JobseekerOnboarding from './flows/JobseekerOnboarding';
import EmployerOnboarding from './flows/EmployerOnboarding';

const VALID_ROLES = ['startup', 'mentor', 'investor', 'jobseeker', 'employer'] as const;

function OnboardingContent() {
  const { user } = useAuth() as unknown as { user: unknown };
  const userRole = primaryRole(user) as (typeof VALID_ROLES)[number] | undefined;
  const activeRole = userRole && VALID_ROLES.includes(userRole) ? userRole : 'startup';

  return (
    <OnboardingShell>
      {activeRole === 'startup' && <StartupOnboarding />}
      {activeRole === 'mentor' && <MentorOnboarding />}
      {activeRole === 'investor' && <InvestorOnboarding />}
      {activeRole === 'jobseeker' && <JobseekerOnboarding />}
      {activeRole === 'employer' && <EmployerOnboarding />}
    </OnboardingShell>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="fm-app flex min-h-screen items-center justify-center">
          <div className="flex items-center gap-3 text-sm font-medium" style={{ color: 'var(--fm-ink)' }}>
            <Spinner size={18} label="Loading Forma Onboarding" />
            <span>Loading Forma Onboarding…</span>
          </div>
        </div>
      }
    >
      <OnboardingContent />
    </Suspense>
  );
}
