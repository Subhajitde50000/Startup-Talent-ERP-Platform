'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Badge, Button, Card, Icon, Spinner } from '@/components/ui/index';
import { useAuth } from '@/lib/auth-context';
import { api, ApiError, getAccessToken } from '@/lib/api/client';

interface AcceptedOrg {
  name: string;
  my_role?: string;
}

export default function AcceptInvitePage() {
  const { token } = useParams<{ token?: string }>();
  const router = useRouter();
  const { user, loading } = useAuth() as unknown as { user: unknown; loading: boolean };
  const [status, setStatus] = useState<'working' | 'accepted' | 'error'>('working');
  const [message, setMessage] = useState('');
  const [org, setOrg] = useState<AcceptedOrg | null>(null);
  const [busy, setBusy] = useState(false);

  const accept = async () => {
    if (busy) return;
    setBusy(true);
    setStatus('working');
    try {
      const result = (await api.invites.accept(String(token))) as AcceptedOrg;
      setOrg(result);
      setStatus('accepted');
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Could not accept this invite.');
      setStatus('error');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!loading && user && getAccessToken() && status === 'working' && !busy) {
      accept();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user]);

  return (
    <div className="fm-app flex min-h-screen items-center justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md" style={{ maxWidth: 440 }}>
        <Card variant="lg">
          <div className="mb-4 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--fm-muted)' }}>
              Forma · Organization invite
            </span>
            <Badge variant="neutral">Team Access</Badge>
          </div>

          {loading || (Boolean(user) && status === 'working' && !message) ? (
            <div className="flex items-center gap-3 py-4 text-sm" style={{ color: 'var(--fm-muted)' }}>
              <Spinner size={16} label="Checking your invite" />
              <span>Checking your invite…</span>
            </div>
          ) : null}

          {status === 'accepted' && org ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2" style={{ color: 'var(--fm-green)' }}>
                <Icon name="done" size={24} />
                <h1 className="fm-display text-xl font-bold" style={{ color: 'var(--fm-ink)' }}>
                  You&apos;re on the team
                </h1>
              </div>
              <p className="text-sm" style={{ color: 'var(--fm-muted)' }}>
                You joined <strong style={{ color: 'var(--fm-ink)' }}>{org.name}</strong> as{' '}
                <strong style={{ color: 'var(--fm-ink)' }}>
                  {org.my_role ? org.my_role.charAt(0).toUpperCase() + org.my_role.slice(1) : 'member'}
                </strong>.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link href="/startup/team" className="fm-btn fm-btn--primary">
                  Open team page
                </Link>
                <Link href="/startup/dashboard" className="fm-btn fm-btn--light">
                  Go to dashboard
                </Link>
              </div>
            </div>
          ) : null}

          {status === 'error' ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2" style={{ color: '#B42318' }}>
                <Icon name="warning" size={24} />
                <h1 className="fm-display text-xl font-bold" style={{ color: 'var(--fm-ink)' }}>
                  Invite unavailable
                </h1>
              </div>
              <p className="text-sm" role="alert" style={{ color: 'var(--fm-muted)' }}>
                {message}
              </p>
              <p className="text-xs" style={{ color: 'var(--fm-faint)' }}>
                Invites are bound to the invited email — sign in with that address, or ask an owner to send a new invite.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link href={`/login?next=/invites/${token}`} className="fm-btn fm-btn--primary">
                  Sign in with another account
                </Link>
                <Button variant="light" onClick={() => router.push('/')}>
                  Home
                </Button>
              </div>
            </div>
          ) : null}

          {!loading && !user && status !== 'accepted' ? (
            <div className="space-y-4">
              <h1 className="fm-display text-xl font-bold" style={{ color: 'var(--fm-ink)' }}>
                Join your team on Forma
              </h1>
              <p className="text-sm" style={{ color: 'var(--fm-muted)' }}>
                You have been invited to join an organization. To accept, create a new account or sign in using the email address where you received this invite.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link href={`/register?next=/invites/${token}`} className="fm-btn fm-btn--primary">
                  Create account to accept
                </Link>
                <Link href={`/login?next=/invites/${token}`} className="fm-btn fm-btn--light">
                  Sign in
                </Link>
              </div>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
