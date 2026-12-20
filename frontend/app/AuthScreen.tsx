'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge, Button, Card, Icon } from '@/components/ui/index';
import type { IconName } from '@/lib/icons';
import { api, ApiError } from '@/lib/api/client';
import { landingPath, needsOnboarding, useAuth } from '@/lib/auth-context';
import {
  clearPendingEmail,
  clearSignupDraft,
  getPendingEmail,
  getSignupDraft,
  setPendingEmail,
  setSignupDraft,
} from '@/lib/signup-draft';

export type AuthPageMode = 'login' | 'register' | 'role' | 'verify' | 'forgot' | 'reset';

type ApiRole = 'startup' | 'mentor' | 'investor' | 'jobseeker' | 'employer';

const ROLES: { name: string; desc: string; icon: IconName; apiRole: ApiRole }[] = [
  { name: 'Startup', desc: 'Build and grow a company', icon: 'startupProfile', apiRole: 'startup' },
  { name: 'Mentor', desc: 'Share experience and guide founders', icon: 'mentor', apiRole: 'mentor' },
  { name: 'Investor', desc: 'Discover and support ambitious teams', icon: 'investors', apiRole: 'investor' },
  { name: 'Job seeker', desc: 'Find your next meaningful role', icon: 'team', apiRole: 'jobseeker' },
  { name: 'Employer', desc: 'Build a team that moves you forward', icon: 'hiring', apiRole: 'employer' },
];

const TITLES: Record<AuthPageMode, [string, string]> = {
  login: ['Welcome back', 'Sign in to continue to your workspace.'],
  register: ['Create your account', 'One account for the people building what’s next.'],
  role: ['How will you use Forma?', 'Choose a starting point. You can add other roles later.'],
  verify: ['Verify your email', 'We sent a six-digit code to your inbox.'],
  forgot: ['Forgot your password?', 'Enter your email and we’ll send you a reset link.'],
  reset: ['Set a new password', 'Choose a strong password you haven’t used before.'],
};

export default function AuthScreen({ page }: { page: AuthPageMode }) {
  const router = useRouter();
  const { user, loading: authLoading, login, verifyEmail } = useAuth() as unknown as {
    user: unknown;
    loading: boolean;
    login: (email: string, password: string) => Promise<unknown>;
    verifyEmail: (email: string, code: string) => Promise<unknown>;
  };

  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [role, setRole] = useState('');
  const [err, setErr] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState('');
  const [token, setToken] = useState('');
  const [nextUrl, setNextUrl] = useState('');

  const [title, subtitle] = TITLES[page] || TITLES.login;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const n = params.get('next');
    if (n && n.startsWith('/')) {
      setNextUrl(n);
    }
    if (page === 'reset') {
      const t = params.get('token') || '';
      setToken(t);
      if (!t) setErr('This reset link is invalid or expired. Please request a new one.');
    }
  }, [page]);

  useEffect(() => {
    if (page !== 'login' || authLoading || !user) return;
    if (nextUrl && !needsOnboarding(user)) {
      router.replace(nextUrl);
    } else {
      router.replace(landingPath(user));
    }
  }, [page, authLoading, user, nextUrl, router]);

  useEffect(() => {
    if (authLoading) return;
    if (page === 'role' && !getSignupDraft().email) router.replace('/register');
    if (page === 'verify' && !getPendingEmail()) router.replace('/register');
  }, [page, authLoading, router]);

  const fail = (e: unknown) => {
    setBusy(false);
    setResending(false);
    setErr(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      if (page === 'login') {
        if (!email || !password) {
          setErr('Enter your email and password.');
          return;
        }
        setBusy(true);
        const me = await login(email, password);
        if (nextUrl && !needsOnboarding(me)) {
          router.replace(nextUrl);
        } else {
          router.replace(landingPath(me));
        }
        return;
      }

      if (page === 'register') {
        if (!email) {
          setErr('Enter your email address.');
          return;
        }
        if (password.length < 12) {
          setErr('Use at least 12 characters for your password.');
          return;
        }
        setBusy(true);
        setSignupDraft(email, password);
        router.push(`/register/role${nextUrl ? `?next=${encodeURIComponent(nextUrl)}` : ''}`);
        return;
      }

      if (page === 'role') {
        const selected = ROLES.find((r) => r.name === role);
        if (!selected) {
          setErr('Choose how you will use the platform.');
          return;
        }
        const draft = getSignupDraft();
        if (!draft.email || !draft.password) {
          setErr('Please enter your details on the previous step.');
          router.replace('/register');
          return;
        }
        setBusy(true);
        await api.auth.register({
          email: draft.email,
          password: draft.password,
          role: selected.apiRole,
        });
        setPendingEmail(draft.email);
        router.push(`/verify-email${nextUrl ? `?next=${encodeURIComponent(nextUrl)}` : ''}`);
        return;
      }

      if (page === 'verify') {
        const pending = getPendingEmail();
        if (!pending) {
          setErr('No pending verification. Please create an account first.');
          return;
        }
        if (!/^\d{6}$/.test(code)) {
          setErr('Enter the six-digit code from your email.');
          return;
        }
        setBusy(true);
        const me = await verifyEmail(pending, code);
        clearPendingEmail();
        clearSignupDraft();
        if (nextUrl && !needsOnboarding(me)) {
          router.replace(nextUrl);
        } else {
          router.replace(landingPath(me));
        }
        return;
      }

      if (page === 'forgot') {
        if (!email) {
          setErr('Enter your email address.');
          return;
        }
        setBusy(true);
        const res = await api.auth.forgotPassword({ email });
        setNotice(res.message);
        return;
      }

      if (page === 'reset') {
        if (!token) {
          setErr('This reset link is invalid or expired. Please request a new one.');
          return;
        }
        if (password.length < 12) {
          setErr('Use at least 12 characters for your password.');
          return;
        }
        if (password !== confirm) {
          setErr('Passwords do not match.');
          return;
        }
        setBusy(true);
        const res = await api.auth.resetPassword({ token, new_password: password });
        setNotice(res.message);
        return;
      }
    } catch (e) {
      fail(e);
    }
  };

  const resend = async () => {
    setErr('');
    setResendMsg('');
    const pending = getPendingEmail();
    if (!pending) {
      setErr('No pending verification. Please create an account first.');
      return;
    }
    setResending(true);
    try {
      const res = await api.auth.resendVerification({ email: pending });
      setResendMsg(res.message);
    } catch (e) {
      fail(e);
    } finally {
      setResending(false);
    }
  };

  const submitLabel =
    page === 'login'
      ? 'Sign in'
      : page === 'register'
        ? 'Create account'
        : page === 'role'
          ? 'Continue'
          : page === 'verify'
            ? 'Verify email'
            : page === 'forgot'
              ? 'Send reset link'
              : page === 'reset'
                ? 'Update password'
                : 'Continue';

  return (
    <main className="fm-app min-h-screen lg:grid lg:grid-cols-12">
      <aside
        className="hidden min-h-screen flex-col justify-between px-12 py-10 lg:col-span-5 lg:flex xl:px-16"
        style={{ background: 'var(--fm-green-deep)', color: 'var(--fm-cream)' }}
      >
        <Link href="/login" className="flex items-center gap-3">
          <span
            className="fm-display grid h-9 w-9 place-items-center rounded-full border text-base font-bold"
            style={{ borderColor: 'rgba(246, 241, 231, 0.3)' }}
          >
            F
          </span>
          <span className="fm-display text-lg font-bold tracking-tight">forma</span>
        </Link>

        <div className="max-w-lg">
          <div className="mb-6 h-0.5 w-12" style={{ background: 'var(--fm-gold)' }} />
          <h1 className="fm-display text-4xl font-bold leading-tight">
            From first idea to funded company, and the team that builds it.
          </h1>
          <p className="mt-5 max-w-sm text-sm leading-relaxed opacity-80">
            One considered space for founders, mentors, investors and the talent shaping tomorrow.
          </p>
        </div>

        <p className="text-xs tracking-wide opacity-75">
          Mentors · Investors · Talent · Startups
        </p>
      </aside>

      <section className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-8 lg:col-span-7">
        <div className="mx-auto w-full max-w-md space-y-6" style={{ maxWidth: 440 }}>
          <Link href="/login" className="flex items-center gap-2 font-semibold lg:hidden">
            <span
              className="fm-display grid h-8 w-8 place-items-center rounded-full border text-sm font-bold"
              style={{ borderColor: 'var(--fm-border)', background: 'var(--fm-surface)' }}
            >
              F
            </span>
            <span className="fm-display text-base font-bold">forma</span>
          </Link>

          <div>
            <h2 className="fm-display text-2xl font-bold" style={{ color: 'var(--fm-ink)' }}>
              {title}
            </h2>
            <p className="mt-1.5 text-sm" style={{ color: 'var(--fm-muted)' }}>
              {subtitle}
            </p>
          </div>

          <Card variant="lg">
            {notice ? (
              <div role="status" aria-live="polite" className="space-y-3 text-sm" style={{ color: 'var(--fm-ink)' }}>
                <div className="flex items-center gap-2">
                  <Icon name="done" size={18} />
                  <span className="font-semibold">Done</span>
                </div>
                <p style={{ color: 'var(--fm-muted)' }}>{notice}</p>
                {page === 'reset' && (
                  <p className="pt-2">
                    <Link href="/login" className="inline-flex items-center gap-1 font-semibold hover:underline">
                      Go to sign in <Icon name="next" size={14} />
                    </Link>
                  </p>
                )}
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4" noValidate>
                {page === 'role' && (
                  <div className="space-y-2.5">
                    {ROLES.map((item) => {
                      const active = role === item.name;
                      return (
                        <button
                          type="button"
                          key={item.name}
                          onClick={() => setRole(item.name)}
                          aria-pressed={active}
                          className="flex w-full items-center gap-3 border p-3.5 text-left transition-colors"
                          style={{
                            borderRadius: 'var(--fm-r-sm)',
                            borderColor: active ? 'var(--fm-green)' : 'var(--fm-border)',
                            background: active ? 'var(--fm-green-soft)' : 'var(--fm-surface)',
                          }}
                        >
                          <Icon name={item.icon} size={18} />
                          <span className="flex-1">
                            <strong className="block text-sm" style={{ color: 'var(--fm-ink)' }}>
                              {item.name}
                            </strong>
                            <small className="text-xs" style={{ color: 'var(--fm-muted)' }}>
                              {item.desc}
                            </small>
                          </span>
                          {active && <Badge variant="soft">Selected</Badge>}
                        </button>
                      );
                    })}
                  </div>
                )}

                {page === 'verify' && (
                  <div
                    className="flex items-start gap-2.5 border p-3 text-xs"
                    style={{
                      borderRadius: 'var(--fm-r-sm)',
                      borderColor: 'var(--fm-border)',
                      background: 'var(--fm-bg)',
                      color: 'var(--fm-muted)',
                    }}
                  >
                    <Icon name="notifications" size={16} className="mt-0.5 shrink-0" />
                    <span>Check spam too. The six-digit code expires in 10 minutes.</span>
                  </div>
                )}

                {page !== 'role' && (
                  <>
                    {page !== 'verify' && (
                      <div>
                        <label
                          htmlFor="auth-email"
                          className="mb-1.5 block text-xs font-medium"
                          style={{ color: 'var(--fm-ink)' }}
                        >
                          Email address
                        </label>
                        <input
                          id="auth-email"
                          className="fm-input"
                          type="email"
                          autoComplete="email"
                          placeholder="you@company.com"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                      </div>
                    )}

                    {page === 'login' && (
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <label
                            htmlFor="auth-password"
                            className="text-xs font-medium"
                            style={{ color: 'var(--fm-ink)' }}
                          >
                            Password
                          </label>
                          <Link
                            className="text-xs font-medium hover:underline"
                            style={{ color: 'var(--fm-muted)' }}
                            href="/forgot-password"
                          >
                            Forgot password?
                          </Link>
                        </div>
                        <div className="relative">
                          <input
                            id="auth-password"
                            className="fm-input"
                            style={{ paddingRight: 64 }}
                            type={show ? 'text' : 'password'}
                            autoComplete="current-password"
                            placeholder="Enter your password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                          />
                          <button
                            type="button"
                            onClick={() => setShow(!show)}
                            aria-label={show ? 'Hide password' : 'Show password'}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold"
                            style={{ color: 'var(--fm-muted)' }}
                          >
                            {show ? 'Hide' : 'Show'}
                          </button>
                        </div>
                      </div>
                    )}

                    {(page === 'register' || page === 'reset') && (
                      <div>
                        <label
                          htmlFor="auth-new-password"
                          className="mb-1.5 block text-xs font-medium"
                          style={{ color: 'var(--fm-ink)' }}
                        >
                          {page === 'register' ? 'Password' : 'New password'}
                        </label>
                        <input
                          id="auth-new-password"
                          className="fm-input"
                          type="password"
                          minLength={12}
                          autoComplete="new-password"
                          placeholder="At least 12 characters"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                        />
                        <p className="mt-1 text-xs" style={{ color: 'var(--fm-muted)' }}>
                          Use at least 12 characters.
                        </p>
                      </div>
                    )}

                    {page === 'reset' && (
                      <div>
                        <label
                          htmlFor="auth-confirm-password"
                          className="mb-1.5 block text-xs font-medium"
                          style={{ color: 'var(--fm-ink)' }}
                        >
                          Confirm new password
                        </label>
                        <input
                          id="auth-confirm-password"
                          className="fm-input"
                          type="password"
                          minLength={12}
                          placeholder="Re-enter your password"
                          required
                          value={confirm}
                          onChange={(e) => setConfirm(e.target.value)}
                        />
                      </div>
                    )}

                    {page === 'verify' && (
                      <div>
                        <label
                          htmlFor="auth-verify-code"
                          className="mb-1.5 block text-xs font-medium"
                          style={{ color: 'var(--fm-ink)' }}
                        >
                          Verification code
                        </label>
                        <input
                          id="auth-verify-code"
                          className="fm-input text-center font-mono tracking-[0.4em]"
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="000000"
                          required
                          value={code}
                          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        />
                      </div>
                    )}
                  </>
                )}

                {err && (
                  <div
                    role="alert"
                    className="border p-3 text-xs"
                    style={{
                      borderRadius: 'var(--fm-r-sm)',
                      borderColor: 'rgba(180, 35, 24, 0.3)',
                      background: '#FBE9E7',
                      color: '#B42318',
                    }}
                  >
                    {err}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  loading={busy}
                  disabled={busy}
                  className="w-full justify-center"
                >
                  {submitLabel}
                  <Icon name="next" size={14} />
                </Button>

                {page === 'login' && (
                  <p className="text-center text-xs" style={{ color: 'var(--fm-muted)' }}>
                    New here?{' '}
                    <Link
                      href={`/register${nextUrl ? `?next=${encodeURIComponent(nextUrl)}` : ''}`}
                      className="font-semibold hover:underline"
                      style={{ color: 'var(--fm-ink)' }}
                    >
                      Create an account
                    </Link>
                  </p>
                )}

                {page === 'register' && (
                  <p className="text-center text-xs" style={{ color: 'var(--fm-muted)' }}>
                    Already have an account?{' '}
                    <Link
                      href={`/login${nextUrl ? `?next=${encodeURIComponent(nextUrl)}` : ''}`}
                      className="font-semibold hover:underline"
                      style={{ color: 'var(--fm-ink)' }}
                    >
                      Sign in
                    </Link>
                  </p>
                )}

                {page === 'forgot' && (
                  <p className="text-center text-xs">
                    <Link href="/login" className="font-semibold hover:underline" style={{ color: 'var(--fm-ink)' }}>
                      Back to sign in
                    </Link>
                  </p>
                )}

                {page === 'reset' && (
                  <p className="text-center text-xs">
                    <Link href="/login" className="font-semibold hover:underline" style={{ color: 'var(--fm-ink)' }}>
                      Cancel and go back
                    </Link>
                  </p>
                )}

                {page === 'verify' && (
                  <div className="space-y-2 text-center text-xs" style={{ color: 'var(--fm-muted)' }}>
                    <p>
                      Didn’t get a code?{' '}
                      <button
                        type="button"
                        onClick={resend}
                        disabled={resending}
                        className="font-semibold hover:underline"
                        style={{ color: 'var(--fm-green)' }}
                      >
                        {resending ? 'Sending…' : 'Resend code'}
                      </button>
                    </p>
                    {resendMsg && (
                      <p role="status" aria-live="polite" style={{ color: 'var(--fm-green)' }}>
                        {resendMsg}
                      </p>
                    )}
                  </div>
                )}

                {page === 'role' && (
                  <p className="text-center text-xs" style={{ color: 'var(--fm-muted)' }}>
                    Already have an account?{' '}
                    <Link href="/login" className="font-semibold hover:underline" style={{ color: 'var(--fm-ink)' }}>
                      Sign in
                    </Link>
                  </p>
                )}
              </form>
            )}
          </Card>

          {page === 'login' && (
            <div className="flex items-center justify-center gap-2 text-xs" style={{ color: 'var(--fm-muted)' }}>
              <Icon name="trust" size={14} />
              <span>Secure sign-in</span>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
