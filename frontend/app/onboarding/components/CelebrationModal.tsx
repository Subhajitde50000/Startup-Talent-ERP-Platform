'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Badge, Button, Icon } from '@/components/ui/index';

interface ProfileSummaryItem {
  label: string;
  value?: string;
}

interface CelebrationModalProps {
  role?: string;
  roleLabel: string;
  profileSummary: ProfileSummaryItem[];
  dashboardUrl: string;
  onClose?: () => void;
}

export default function CelebrationModal({
  roleLabel,
  profileSummary,
  dashboardUrl,
  onClose,
}: CelebrationModalProps) {
  const router = useRouter();

  const handleLaunch = () => {
    if (onClose) onClose();
    router.push(dashboardUrl);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div
        className="w-full max-w-lg overflow-hidden border shadow-2xl"
        style={{
          borderRadius: 'var(--fm-r-lg)',
          borderColor: 'var(--fm-border)',
          background: 'var(--fm-surface)',
        }}
      >
        <div
          className="px-6 py-8 text-center"
          style={{ background: 'var(--fm-green-deep)', color: 'var(--fm-cream)' }}
        >
          <div
            className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl"
            style={{ background: 'rgba(233, 180, 76, 0.2)', color: 'var(--fm-gold)' }}
          >
            <Icon name="readiness" size={24} />
          </div>
          <Badge variant="soft">Onboarding Complete</Badge>
          <h2 className="fm-display mt-3 text-2xl font-bold">
            Your {roleLabel} Workspace is Ready
          </h2>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed opacity-85 sm:text-sm">
            Your profile has been saved. We’ve customized your Forma dashboard with tools and workflows tailored for your goals.
          </p>
        </div>

        <div className="space-y-4 p-6">
          <div
            className="space-y-2.5 border p-4"
            style={{
              borderRadius: 'var(--fm-r-sm)',
              borderColor: 'var(--fm-border)',
              background: 'var(--fm-bg)',
            }}
          >
            <div
              className="flex items-center justify-between border-b pb-2 text-xs"
              style={{ borderColor: 'var(--fm-border)' }}
            >
              <span className="font-semibold uppercase tracking-wider" style={{ color: 'var(--fm-muted)' }}>
                Active Role
              </span>
              <Badge variant="neutral">{roleLabel}</Badge>
            </div>
            <div className="space-y-1.5 text-xs">
              {profileSummary.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--fm-muted)' }}>{item.label}</span>
                  <span className="font-semibold" style={{ color: 'var(--fm-ink)' }}>
                    {item.value || 'Configured'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div
            className="flex items-center gap-2 border px-3 py-2.5 text-xs"
            style={{
              borderRadius: 'var(--fm-r-sm)',
              borderColor: 'var(--fm-amber-border)',
              background: 'var(--fm-amber-bg)',
              color: 'var(--fm-amber-ink)',
            }}
          >
            <Icon name="trust" size={16} className="shrink-0" />
            <span>Profile saved. You can update any details anytime from Settings.</span>
          </div>

          <div className="flex flex-col-reverse gap-2.5 pt-1 sm:flex-row">
            <Button variant="light" onClick={onClose} className="flex-1 justify-center">
              Review Responses
            </Button>
            <Button variant="primary" onClick={handleLaunch} className="flex-1 justify-center">
              Go to Dashboard
              <Icon name="next" size={14} />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
