'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge, Button, Card, Icon } from '@/components/ui/index';
import { FieldError, fieldErrorsFrom } from '@/components/async-state';
import { safeAdminNext, useAdminAuth } from '@/lib/auth-context';

interface MfaChallenge {
  challenge_token: string;
  status: string;
  secret?: string;
  otpauth_uri?: string;
  expires_in?: number;
}

function nextPath() {
  if (typeof window === 'undefined') return '/admin/dashboard';
  return safeAdminNext(new URLSearchParams(window.location.search).get('next'));
}

function groupSecret(secret?: string) {
  return (secret || '').replace(/(.{4})/g, '$1 ').trim();
}

export default function AdminLoginPage() {
  const router = useRouter();
  const adminAuth = useAdminAuth() as unknown as {
    loading: boolean;
    admin: unknown;
    login: (email: string, password: string) => Promise<MfaChallenge>;
    verifyMfa: (token: string, code: string) => Promise<{ recovery_codes?: string[] }>;
  } | null;

  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'credentials' | 'mfa' | 'enroll' | 'recovery'>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [challenge, setChallenge] = useState<MfaChallenge | null>(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [savedCodes, setSavedCodes] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (adminAuth && !adminAuth.loading && adminAuth.admin && step === 'credentials') {
      router.replace(nextPath());
    }
  }, [adminAuth, step, router]);

  const showError = (err: unknown) => {
    setFieldErrors(fieldErrorsFrom(err) as Record<string, string>);
    const msg =
      err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
        ? err.message
        : 'Something went wrong. Please try again.';
    setError(msg);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    if (!email || !password) {
      setError('Please provide both work email and password.');
      return;
    }
    if (!adminAuth) return;
    setBusy(true);
    try {
      const res = await adminAuth.login(email.trim(), password);
      setPassword('');
      setChallenge(res);
      setCode('');
      setStep(res.status === 'mfa_enrollment_required' ? 'enroll' : 'mfa');
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    if (!code.trim()) {
      setError('Enter the code from your authenticator app.');
      return;
    }
    if (!adminAuth || !challenge) return;
    setBusy(true);
    try {
      const tokens = await adminAuth.verifyMfa(challenge.challenge_token, code.trim());
      setChallenge(null);
      setCode('');
      if (tokens.recovery_codes?.length) {
        setRecoveryCodes(tokens.recovery_codes);
        setStep('recovery');
      } else {
        setSuccessMsg('Authentication successful — redirecting to Admin Console…');
        router.replace(nextPath());
      }
    } catch (err: unknown) {
      const eObj = err as { code?: string; status?: number };
      if (eObj?.code === 'INVALID_TOKEN' || eObj?.status === 429) {
        setStep('credentials');
        setChallenge(null);
      }
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const startOver = () => {
    setStep('credentials');
    setChallenge(null);
    setCode('');
    setError('');
    setFieldErrors({});
  };

  const copyText = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setSuccessMsg(msg);
      setTimeout(() => setSuccessMsg(''), 2500);
    } catch {
      setError('Copy failed — select the text and copy it manually.');
    }
  };

  const finishRecovery = () => {
    setRecoveryCodes([]);
    setSuccessMsg('Authentication successful — redirecting to Admin Console…');
    router.replace(nextPath());
  };

  const isProd = process.env.NODE_ENV === 'production';

  return (
    <div className="fm-app flex min-h-screen flex-col justify-between">
      <div
        className="border-b px-4 py-2 text-center text-xs font-medium"
        style={{
          background: 'var(--fm-surface)',
          borderColor: 'var(--fm-border)',
          color: 'var(--fm-muted)',
        }}
      >
        <span>
          FORMA ADMIN CONSOLE ·{' '}
          {isProd ? 'PRODUCTION ENVIRONMENT (AUDIT LOGGED)' : 'NON-PRODUCTION ENVIRONMENT'}
        </span>
      </div>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="mx-auto w-full max-w-md space-y-6" style={{ maxWidth: 440 }}>
          <div className="flex items-center gap-3">
            <div
              className="fm-display grid h-11 w-11 shrink-0 place-items-center border text-sm font-bold shadow-xs"
              style={{
                borderRadius: 'var(--fm-r-sm)',
                borderColor: 'var(--fm-border)',
                background: 'var(--fm-surface)',
                color: 'var(--fm-ink)',
              }}
            >
              ADM
            </div>
            <div>
              <h1
                className="fm-display text-xl font-bold"
                style={{ color: 'var(--fm-ink)' }}
              >
                Admin Console
              </h1>
              <p className="text-xs" style={{ color: 'var(--fm-muted)' }}>
                Internal operations console · {isProd ? 'Audit logged' : 'Synthetic environment'}
              </p>
            </div>
          </div>

          <Card variant="lg">
            <div className="mb-5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon name="trust" size={16} />
                <h2
                  className="fm-display text-base font-bold"
                  style={{ color: 'var(--fm-ink)' }}
                >
                  Operator authentication
                </h2>
              </div>
              <Badge variant="neutral">MFA Required</Badge>
            </div>

            <div className="space-y-4">
              {successMsg && (
                <div
                  className="flex items-center gap-2 border p-3 text-xs"
                  style={{
                    borderRadius: 'var(--fm-r-sm)',
                    borderColor: 'var(--fm-border)',
                    background: 'var(--fm-green-soft)',
                    color: 'var(--fm-ink)',
                  }}
                >
                  <Icon name="done" size={15} className="shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              {error && (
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
                  {error}
                </div>
              )}

              {step === 'credentials' && (
                <form onSubmit={handleSignIn} className="space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="admin-email"
                      className="mb-1.5 block text-xs font-medium"
                      style={{ color: 'var(--fm-ink)' }}
                    >
                      Work Email
                    </label>
                    <input
                      id="admin-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="username"
                      placeholder="operator@company.in"
                      required
                      aria-invalid={Boolean(fieldErrors.email)}
                      className="fm-input"
                    />
                    <FieldError>{fieldErrors.email}</FieldError>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label
                        htmlFor="admin-password"
                        className="text-xs font-medium"
                        style={{ color: 'var(--fm-ink)' }}
                      >
                        Password
                      </label>
                      <Link
                        href="/admin/help"
                        className="text-xs font-medium hover:underline"
                        style={{ color: 'var(--fm-muted)' }}
                      >
                        Reset password
                      </Link>
                    </div>
                    <div className="relative">
                      <input
                        id="admin-password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="current-password"
                        placeholder="Enter operator password"
                        required
                        aria-invalid={Boolean(fieldErrors.password)}
                        className="fm-input"
                        style={{ paddingRight: 64 }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold"
                        style={{ color: 'var(--fm-muted)' }}
                      >
                        {showPassword ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    <FieldError>{fieldErrors.password}</FieldError>
                  </div>

                  <Button
                    disabled={busy || !adminAuth}
                    type="submit"
                    variant="primary"
                    className="w-full justify-center"
                  >
                    {busy ? 'Authenticating Operator…' : 'Sign In'}
                    <Icon name="next" size={14} />
                  </Button>
                </form>
              )}

              {(step === 'mfa' || step === 'enroll') && challenge && (
                <form onSubmit={handleVerify} className="space-y-4" noValidate>
                  {step === 'enroll' ? (
                    <div className="space-y-3">
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--fm-muted)' }}>
                        Multi-factor authentication is required for every admin account. Add this key to an authenticator app, then enter the 6-digit code.
                      </p>
                      <div
                        className="border p-3"
                        style={{
                          borderRadius: 'var(--fm-r-sm)',
                          borderColor: 'var(--fm-border)',
                          background: 'var(--fm-bg)',
                        }}
                      >
                        <span className="mb-1 block text-xs" style={{ color: 'var(--fm-muted)' }}>
                          Setup key (shown once)
                        </span>
                        <div className="flex items-center justify-between gap-2">
                          <code
                            className="break-all font-mono text-sm font-semibold tracking-wider"
                            style={{ color: 'var(--fm-ink)' }}
                          >
                            {groupSecret(challenge.secret)}
                          </code>
                          <Button
                            type="button"
                            variant="light"
                            onClick={() => copyText(challenge.secret || '', 'Setup key copied.')}
                          >
                            Copy
                          </Button>
                        </div>
                        {challenge.otpauth_uri && (
                          <a
                            href={challenge.otpauth_uri}
                            className="mt-2 inline-block text-xs font-medium hover:underline"
                            style={{ color: 'var(--fm-green)' }}
                          >
                            Open in authenticator app on this device
                          </a>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--fm-muted)' }}>
                      Enter the 6-digit code from your authenticator app. Lost your device? Use one of your recovery codes instead.
                    </p>
                  )}

                  <div>
                    <label
                      htmlFor="admin-mfa-code"
                      className="mb-1.5 block text-xs font-medium"
                      style={{ color: 'var(--fm-ink)' }}
                    >
                      {step === 'enroll' ? 'Authenticator code' : 'Authenticator or recovery code'}
                    </label>
                    <input
                      id="admin-mfa-code"
                      type="text"
                      inputMode={step === 'enroll' ? 'numeric' : 'text'}
                      autoComplete="one-time-code"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder={step === 'enroll' ? '123456' : '123456 or abcde-fghij'}
                      maxLength={16}
                      autoFocus
                      aria-invalid={Boolean(fieldErrors.code)}
                      className="fm-input font-mono tracking-widest"
                    />
                    <FieldError>{fieldErrors.code}</FieldError>
                    <p className="mt-1 text-xs" style={{ color: 'var(--fm-muted)' }}>
                      This step expires in {Math.max(1, Math.round((challenge.expires_in || 0) / 60))} minutes.
                    </p>
                  </div>

                  <Button disabled={busy} type="submit" variant="primary" className="w-full justify-center">
                    {busy ? 'Verifying…' : step === 'enroll' ? 'Confirm & Sign In' : 'Verify & Sign In'}
                  </Button>

                  <button
                    type="button"
                    onClick={startOver}
                    className="inline-flex items-center gap-1 text-xs hover:underline"
                    style={{ color: 'var(--fm-muted)' }}
                  >
                    <Icon name="chevronRight" size={13} className="rotate-180" />
                    Use a different account
                  </button>
                </form>
              )}

              {step === 'recovery' && (
                <div className="space-y-4">
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--fm-muted)' }}>
                    Save these recovery codes somewhere safe. Each one works once if you lose your authenticator. They will not be shown again.
                  </p>
                  <ul
                    className="grid grid-cols-2 gap-2 border p-3 font-mono text-xs"
                    style={{
                      borderRadius: 'var(--fm-r-sm)',
                      borderColor: 'var(--fm-border)',
                      background: 'var(--fm-bg)',
                      color: 'var(--fm-ink)',
                    }}
                  >
                    {recoveryCodes.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                  <Button
                    type="button"
                    variant="light"
                    onClick={() => copyText(recoveryCodes.join('\n'), 'Recovery codes copied.')}
                  >
                    Copy all codes
                  </Button>
                  <label className="flex items-center gap-2 text-xs" style={{ color: 'var(--fm-ink)' }}>
                    <input
                      type="checkbox"
                      checked={savedCodes}
                      onChange={(e) => setSavedCodes(e.target.checked)}
                    />
                    I have saved my recovery codes
                  </label>
                  <Button
                    disabled={!savedCodes}
                    type="button"
                    variant="primary"
                    onClick={finishRecovery}
                    className="w-full justify-center"
                  >
                    Continue to Admin Console
                    <Icon name="next" size={14} />
                  </Button>
                </div>
              )}
            </div>
          </Card>

          <p className="text-center text-xs" style={{ color: 'var(--fm-muted)' }}>
            Protected console. Unauthorized access attempts are monitored and recorded.{' '}
            <Link
              href="/admin/help"
              className="font-semibold hover:underline"
              style={{ color: 'var(--fm-ink)' }}
            >
              Operator Support
            </Link>
          </p>
        </div>
      </main>

      <footer
        className="border-t py-4 text-center text-xs"
        style={{
          borderColor: 'var(--fm-border)',
          color: 'var(--fm-muted)',
        }}
      >
        Startup Talent ERP Platform · Internal Administration Console
      </footer>
    </div>
  );
}
