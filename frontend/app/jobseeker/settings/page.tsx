'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth-context';
import {
  AppShell,
  Banner,
  Button,
  Card,
  FilterChips,
  PageHeader,
  Switch,
  ToastProvider,
  useToast,
} from '@/components/ui/index';
import { JobSeekerSettingsSkeletonContent } from './loading';

type SettingsSection = 'Profile' | 'Preferences' | 'Privacy' | 'Notifications' | 'Danger';

const SECTION_OPTIONS: Array<{ value: SettingsSection; label: string }> = [
  { value: 'Profile', label: 'Candidate Profile' },
  { value: 'Preferences', label: 'Job Preferences' },
  { value: 'Privacy', label: 'Privacy & Visibility' },
  { value: 'Notifications', label: 'Notifications' },
  { value: 'Danger', label: 'Delete account' },
];

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--text-muted)',
  marginBottom: 6,
};

function JobSeekerSettingsContent() {
  const { user, refreshUser } = useAuth() as unknown as {
    user: {
      id?: string;
      display_name?: string;
      email?: string;
      phone?: string;
      website_url?: string;
    } | null;
    refreshUser: () => Promise<void>;
  };
  const { toast } = useToast();

  const [activeSection, setActiveSection] = useState<SettingsSection>('Profile');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formData, setFormData] = useState(() => ({
    fullName: user?.display_name || '',
    headline: '',
    email: user?.email || '',
    phone: user?.phone || '',
    portfolioUrl: '',
    minCtc: '',
    workMode: 'Remote & Hybrid',
    publicVisibility: true,
    hideCurrentEmployer: true,
    emailAlerts: true,
  }));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const talent = (await api.talentProfile.me()) as {
          headline?: string;
          salary_expectation?: number | null;
          preferred_mode?: 'remote' | 'hybrid' | 'onsite';
          is_searchable?: boolean;
          hide_current_employer?: boolean;
        } | null;
        if (cancelled || !talent) return;
        const modeLabel: Record<string, string> = {
          remote: 'Strictly Remote',
          hybrid: 'Remote & Hybrid',
          onsite: 'On-site / Office',
        };
        setFormData((prev) => ({
          ...prev,
          headline: talent.headline || prev.headline,
          portfolioUrl: user?.website_url || prev.portfolioUrl,
          minCtc:
            talent.salary_expectation != null
              ? `₹${Number(talent.salary_expectation).toLocaleString('en-IN')} / yr`
              : prev.minCtc,
          workMode: talent.preferred_mode ? modeLabel[talent.preferred_mode] : prev.workMode,
          publicVisibility: Boolean(talent.is_searchable ?? prev.publicVisibility),
          hideCurrentEmployer: Boolean(talent.hide_current_employer ?? prev.hideCurrentEmployer),
        }));
      } catch {
        // talent profile simply may not exist yet
      }
      try {
        const prefs = (await api.notificationPreferences.get()) as {
          items: Array<{ category: string; channel: string; is_enabled: boolean }>;
        };
        if (cancelled) return;
        const row = prefs.items.find(
          (x) => x.category === 'email_alerts' && x.channel === 'email'
        );
        if (row) setFormData((prev) => ({ ...prev, emailAlerts: row.is_enabled }));
      } catch {
        // no saved preferences yet — default stays
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await api.users.updateMe({
        display_name: formData.fullName,
        phone: formData.phone || null,
        website_url: formData.portfolioUrl || null,
      });
      await refreshUser();
      const modeMap: Record<string, 'remote' | 'onsite' | 'hybrid'> = {
        'Strictly Remote': 'remote',
        'On-site / Office': 'onsite',
        'Remote & Hybrid': 'hybrid',
      };
      const salary = String(formData.minCtc || '').replace(/[^\d.]/g, '');
      const talentPayload: {
        headline: string | null;
        preferred_mode: 'remote' | 'onsite' | 'hybrid' | null;
        is_searchable: boolean;
        hide_current_employer: boolean;
        salary_expectation?: number;
      } = {
        headline: formData.headline || null,
        preferred_mode: modeMap[formData.workMode] || null,
        is_searchable: formData.publicVisibility,
        hide_current_employer: formData.hideCurrentEmployer,
      };
      if (salary) talentPayload.salary_expectation = Number(salary);
      await api.talentProfile.updateMe(talentPayload);
      await api.notificationPreferences.update([
        { category: 'email_alerts', channel: 'email', is_enabled: formData.emailAlerts },
      ]);
      toast({ title: 'Preferences successfully updated.' });
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : 'Could not save your settings.');
    } finally {
      setSaving(false);
    }
  };

  const submitDeleteRequest = async () => {
    try {
      await api.users.createDeleteRequest();
      setError('');
      toast({ title: 'Data erasure request submitted.' });
    } catch (err: unknown) {
      setError(
        err instanceof ApiError && err.code === 'CONFLICT'
          ? 'You already have an open data request.'
          : err instanceof ApiError
            ? err.message
            : 'Could not submit the request.'
      );
    }
  };

  return (
    <AppShell role="jobseeker">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader
          breadcrumbs={[
            { label: 'Job Seeker', href: '/jobseeker/dashboard' },
            { label: 'Settings' },
          ]}
          title="Job Seeker Settings"
          subtitle="Manage your candidate identity, visibility to startup founders, and career preferences."
          actions={
            activeSection !== 'Danger' ? (
              <Button type="submit" form="jobseeker-settings-form" variant="primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save Settings'}
              </Button>
            ) : undefined
          }
        />

        {error && <Banner>{error}</Banner>}

        <div>
          <FilterChips
            options={SECTION_OPTIONS}
            value={activeSection}
            onChange={(v) => setActiveSection(v as SettingsSection)}
            ariaLabel="Settings sections"
          />
        </div>

        <form
          id="jobseeker-settings-form"
          onSubmit={handleSave}
          style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          {activeSection === 'Profile' && (
            <Card>
              <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                Public Candidate Identity
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label htmlFor="fullName" style={labelStyle}>
                    Full Name
                  </label>
                  <input
                    id="fullName"
                    name="fullName"
                    type="text"
                    value={formData.fullName}
                    onChange={handleInputChange}
                    className="fm-input"
                  />
                </div>

                <div>
                  <label htmlFor="headline" style={labelStyle}>
                    Professional Headline
                  </label>
                  <input
                    id="headline"
                    name="headline"
                    type="text"
                    value={formData.headline}
                    onChange={handleInputChange}
                    className="fm-input"
                  />
                </div>

                <div className="fm-row">
                  <div className="fm-col-6">
                    <label htmlFor="email" style={labelStyle}>
                      Email Address
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      value={formData.email}
                      disabled
                      className="fm-input"
                      style={{ background: 'var(--bg-muted)', color: 'var(--text-muted)' }}
                    />
                  </div>
                  <div className="fm-col-6">
                    <label htmlFor="phone" style={labelStyle}>
                      Phone Number
                    </label>
                    <input
                      id="phone"
                      name="phone"
                      type="tel"
                      value={formData.phone}
                      onChange={handleInputChange}
                      className="fm-input"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="portfolioUrl" style={labelStyle}>
                    Portfolio / Website URL
                  </label>
                  <input
                    id="portfolioUrl"
                    name="portfolioUrl"
                    type="url"
                    value={formData.portfolioUrl}
                    onChange={handleInputChange}
                    className="fm-input"
                  />
                </div>
              </div>
            </Card>
          )}

          {activeSection === 'Preferences' && (
            <Card>
              <h2 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                Target Compensation &amp; Work Style
              </h2>
              <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-muted)' }}>
                Salary and work mode save to your talent profile.
              </p>

              <div className="fm-row">
                <div className="fm-col-6">
                  <label htmlFor="minCtc" style={labelStyle}>
                    Desired Minimum Base CTC
                  </label>
                  <input
                    id="minCtc"
                    name="minCtc"
                    type="text"
                    value={formData.minCtc}
                    onChange={handleInputChange}
                    className="fm-input"
                  />
                </div>
                <div className="fm-col-6">
                  <label htmlFor="workMode" style={labelStyle}>
                    Work Mode Preference
                  </label>
                  <select
                    id="workMode"
                    name="workMode"
                    value={formData.workMode}
                    onChange={handleInputChange}
                    className="fm-input"
                  >
                    <option value="Remote & Hybrid">Remote &amp; Hybrid (Preferred)</option>
                    <option value="Strictly Remote">Strictly Remote Only</option>
                    <option value="On-site / Office">On-site / Office</option>
                  </select>
                </div>
              </div>
            </Card>
          )}

          {activeSection === 'Privacy' && (
            <Card>
              <h2 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                Founder Visibility Controls
              </h2>
              <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-muted)' }}>
                Visibility flags save to your talent profile.
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    paddingBottom: 14,
                    borderBottom: '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                      Discoverable to Verified Startups
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Allows vetted founders to reach out directly with private role invitations.
                    </div>
                  </div>
                  <Switch
                    checked={formData.publicVisibility}
                    onCheckedChange={(checked) =>
                      setFormData((prev) => ({ ...prev, publicVisibility: checked }))
                    }
                    label="Discoverable"
                  />
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                      Hide Profile from Current Employer
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Automatically blocks anyone associated with your current company domain.
                    </div>
                  </div>
                  <Switch
                    checked={formData.hideCurrentEmployer}
                    onCheckedChange={(checked) =>
                      setFormData((prev) => ({ ...prev, hideCurrentEmployer: checked }))
                    }
                    label="Hide from current employer"
                  />
                </div>
              </div>
            </Card>
          )}

          {activeSection === 'Notifications' && (
            <Card>
              <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                Notification Channels
              </h2>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                    Email Alerts
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Receive instant notifications for direct founder messages and interview invites.
                  </div>
                </div>
                <Switch
                  checked={formData.emailAlerts}
                  onCheckedChange={(checked) =>
                    setFormData((prev) => ({ ...prev, emailAlerts: checked }))
                  }
                  label="Email alerts"
                />
              </div>
            </Card>
          )}

          {activeSection === 'Danger' && (
            <Card variant="warn">
              <h2 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 700, color: '#be123c' }}>
                Delete account
              </h2>
              <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.55 }}>
                Opens a data erasure request for your account. You can track its status from this page; a team member completes verification before anything is removed.
              </p>
              <Button type="button" variant="dark" onClick={submitDeleteRequest}>
                Request account deletion
              </Button>
            </Card>
          )}
        </form>
      </div>
    </AppShell>
  );
}

export default function SettingsPage() {
  return (
    <ToastProvider>
      <Suspense fallback={<JobSeekerSettingsSkeletonContent />}>
        <JobSeekerSettingsContent />
      </Suspense>
    </ToastProvider>
  );
}
