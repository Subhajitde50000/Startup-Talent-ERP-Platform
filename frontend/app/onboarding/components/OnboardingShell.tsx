'use client';

import React from 'react';
import Link from 'next/link';
import { Badge, Button, Icon } from '@/components/ui/index';
import { clearTokens } from '@/lib/api/client';
import '../onboarding.css';

export default function OnboardingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="fm-app flex min-h-screen flex-col">
      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{
          borderColor: 'var(--fm-border)',
          background: 'rgba(255, 253, 249, 0.94)',
        }}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2.5">
              <span
                className="fm-display flex h-8 w-8 items-center justify-center text-sm font-bold"
                style={{
                  borderRadius: 'var(--fm-r-sm)',
                  background: 'var(--fm-green-deep)',
                  color: 'var(--fm-cream)',
                }}
              >
                F
              </span>
              <span
                className="fm-display text-lg font-bold tracking-tight"
                style={{ color: 'var(--fm-ink)' }}
              >
                Forma
              </span>
            </Link>
            <span
              className="hidden border-l pl-3 text-xs font-medium sm:inline-block"
              style={{ borderColor: 'var(--fm-border)', color: 'var(--fm-muted)' }}
            >
              Onboarding Workspace
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden md:block">
              <Badge variant="neutral">Auto-saving draft</Badge>
            </div>
            <Button
              variant="light"
              onClick={() => {
                try {
                  clearTokens();
                  window.localStorage.clear();
                  window.sessionStorage.clear();
                } catch {
                  // ignore storage errors
                }
                window.location.href = '/login';
              }}
            >
              <Icon name="logout" size={14} />
              Exit
            </Button>
          </div>
        </div>
      </header>

      <main className="fm-onboarding mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>

      <footer
        className="mx-auto w-full max-w-5xl px-4 pb-10 pt-4 text-center text-xs"
        style={{ color: 'var(--fm-muted)' }}
      >
        <p>
          Forma Enterprise Resource Platform · Unified ecosystem for Startups, Mentors, Investors &amp; Talent.
        </p>
      </footer>
    </div>
  );
}
