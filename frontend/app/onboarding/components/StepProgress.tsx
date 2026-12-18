'use client';

import React from 'react';
import { Icon } from '@/components/ui/index';

export interface OnboardingStepItem {
  id?: string;
  title: string;
  subtitle: string;
}

interface StepProgressProps {
  steps: OnboardingStepItem[];
  currentStep: number;
  onStepClick?: (stepNumber: number) => void;
}

export default function StepProgress({ steps, currentStep, onStepClick }: StepProgressProps) {
  const progressPercent = Math.round(((currentStep - 1) / (steps.length - 1 || 1)) * 100);

  return (
    <div className="w-full space-y-3">
      <div className="flex items-center justify-between text-xs" style={{ color: 'var(--fm-muted)' }}>
        <div className="flex items-center gap-2">
          <span className="font-semibold uppercase tracking-wider" style={{ color: 'var(--fm-green)' }}>
            Step {currentStep} of {steps.length}
          </span>
          <span style={{ color: 'var(--fm-border)' }}>|</span>
          <span className="font-semibold" style={{ color: 'var(--fm-ink)' }}>
            {steps[currentStep - 1]?.title}
          </span>
        </div>
        <span className="font-semibold" style={{ color: 'var(--fm-ink)' }}>
          {progressPercent}% complete
        </span>
      </div>

      <div
        className="h-1.5 w-full overflow-hidden rounded-full"
        style={{ background: 'var(--fm-track)' }}
      >
        <div
          className="h-full rounded-full transition-all duration-500 ease-out"
          style={{
            width: `${Math.max(progressPercent, 6)}%`,
            background: 'var(--fm-green)',
          }}
        />
      </div>

      <nav
        aria-label="Onboarding Progress"
        className="hidden gap-2.5 pt-1 sm:grid"
        style={{ gridTemplateColumns: `repeat(${Math.max(steps.length, 1)}, minmax(0, 1fr))` }}
      >
        {steps.map((s, idx) => {
          const stepNum = idx + 1;
          const isDone = currentStep > stepNum;
          const isCurrent = currentStep === stepNum;
          const isClickable = Boolean(onStepClick && stepNum <= currentStep);

          return (
            <button
              key={s.id || idx}
              type="button"
              disabled={!isClickable}
              onClick={() => isClickable && onStepClick?.(stepNum)}
              className="flex items-center gap-2.5 border p-2.5 text-left transition-colors"
              style={{
                borderRadius: 'var(--fm-r-sm)',
                borderColor: isCurrent
                  ? 'var(--fm-green)'
                  : isDone
                    ? 'var(--fm-border)'
                    : 'var(--fm-border)',
                background: isCurrent
                  ? 'var(--fm-surface)'
                  : isDone
                    ? 'var(--fm-green-soft)'
                    : 'rgba(255, 253, 249, 0.55)',
                opacity: !isCurrent && !isDone ? 0.65 : 1,
                cursor: isClickable ? 'pointer' : 'not-allowed',
              }}
            >
              <div
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                style={{
                  background: isDone || isCurrent ? 'var(--fm-green)' : 'var(--fm-track)',
                  color: isDone || isCurrent ? '#FFFFFF' : 'var(--fm-muted)',
                }}
              >
                {isDone ? <Icon name="done" size={13} strokeWidth={2.5} /> : stepNum}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold" style={{ color: 'var(--fm-ink)' }}>
                  {s.title}
                </p>
                <p className="truncate text-[11px]" style={{ color: 'var(--fm-muted)' }}>
                  {s.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
