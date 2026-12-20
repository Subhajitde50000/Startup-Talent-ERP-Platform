import React from 'react';
import { Icon } from '@/components/ui/index';

export function InvestorDisclaimer({ onLearnMore }: { onLearnMore?: () => void }) {
  return (
    <p className="mt-8 flex items-start gap-2 text-xs leading-5" style={{ color: 'var(--fm-muted)' }}>
      <Icon name="info" size={14} className="mt-0.5 shrink-0" />
      <span>
        The platform introduces startups and investors. It is not a broker or adviser unless licensed. Do your own due diligence and take independent advice.{' '}
        {onLearnMore && (
          <button
            type="button"
            onClick={onLearnMore}
            className="font-semibold underline hover:opacity-80"
            style={{ color: 'var(--fm-green)' }}
          >
            Learn more
          </button>
        )}
      </span>
    </p>
  );
}
